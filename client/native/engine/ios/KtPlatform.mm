#import "KtPlatform.h"

#import <UIKit/UIKit.h>
#import <StoreKit/StoreKit.h>
#import <AppTrackingTransparency/AppTrackingTransparency.h>
#import <GoogleMobileAds/GoogleMobileAds.h>
#import <UserMessagingPlatform/UserMessagingPlatform.h>

#include <string>
#include "application/ApplicationManager.h"
#include "base/Scheduler.h"
#include "cocos/bindings/jswrapper/SeApi.h"

// ------------------------------------------------------------------ JS bridge

/** Sends an event to JS on the game thread: window.ktNative(event, payload). */
static void ktEmit(NSString *event, NSString *payload) {
    NSArray *args = @[ event ?: @"", payload ?: @"" ];
    NSData *json = [NSJSONSerialization dataWithJSONObject:args options:0 error:nil];
    NSString *list = json ? [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] : @"[\"\",\"\"]";
    std::string js = std::string("window.ktNative && window.ktNative.apply(null, ") + list.UTF8String + ")";
    CC_CURRENT_ENGINE()->getScheduler()->performFunctionInCocosThread([js]() {
        se::ScriptEngine::getInstance()->evalString(js.c_str());
    });
}

static UIViewController *ktRootViewController(void) {
    UIWindow *w = UIApplication.sharedApplication.delegate.window;
    UIViewController *vc = w.rootViewController;
    while (vc.presentedViewController) vc = vc.presentedViewController;
    return vc;
}

static void ktOnMain(dispatch_block_t block) {
    if (NSThread.isMainThread) block();
    else dispatch_async(dispatch_get_main_queue(), block);
}

// ------------------------------------------------------------------ state

/** Delegate object for the ad and StoreKit callbacks (the bridge itself is class methods). */
@interface KtPlatformDelegate : NSObject <GADFullScreenContentDelegate, SKProductsRequestDelegate, SKPaymentTransactionObserver>
@property(nonatomic, strong) GADRewardedAd *rewarded;
@property(nonatomic, strong) GADInterstitialAd *interstitial;
@property(nonatomic, strong) GADRewardedInterstitialAd *rewardedInterstitial;
@property(nonatomic) BOOL earned;
@property(nonatomic) BOOL riEarned;
@property(nonatomic, strong) NSMutableDictionary<NSString *, SKProduct *> *products;
/** Transactions waiting for the game to grant them (finished on consume / acknowledge). */
@property(nonatomic, strong) NSMutableDictionary<NSString *, SKPaymentTransaction *> *open;
@property(nonatomic, strong) SKProductsRequest *request;
@property(nonatomic) BOOL observing;
@property(nonatomic, copy) NSString *pendingRoom;
@property(nonatomic) BOOL linkReady;
@end

static KtPlatformDelegate *ktState(void) {
    static KtPlatformDelegate *s;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        s = [[KtPlatformDelegate alloc] init];
        s.products = [NSMutableDictionary dictionary];
        s.open = [NSMutableDictionary dictionary];
    });
    return s;
}

@implementation KtPlatformDelegate

// --- full-screen ads

- (void)adDidDismissFullScreenContent:(id<GADFullScreenPresentingAd>)ad {
    if (ad == (id)self.rewarded || [ad isKindOfClass:GADRewardedAd.class]) {
        ktEmit(@"ads.rewardedDone", self.earned ? @"1" : @"0");
    } else if ([ad isKindOfClass:GADRewardedInterstitialAd.class]) {
        ktEmit(@"ads.riDone", self.riEarned ? @"1" : @"0");
    } else {
        ktEmit(@"ads.interstitialDone", @"1");
    }
}

- (void)ad:(id<GADFullScreenPresentingAd>)ad didFailToPresentFullScreenContentWithError:(NSError *)error {
    if ([ad isKindOfClass:GADRewardedAd.class]) ktEmit(@"ads.rewardedDone", @"0");
    else if ([ad isKindOfClass:GADRewardedInterstitialAd.class]) ktEmit(@"ads.riDone", @"0");
    else ktEmit(@"ads.interstitialDone", @"0");
}

// --- StoreKit products

- (void)productsRequest:(SKProductsRequest *)request didReceiveResponse:(SKProductsResponse *)response {
    NSMutableArray *out = [NSMutableArray array];
    NSNumberFormatter *f = [[NSNumberFormatter alloc] init];
    f.numberStyle = NSNumberFormatterCurrencyStyle;
    for (SKProduct *p in response.products) {
        self.products[p.productIdentifier] = p;
        f.locale = p.priceLocale;
        [out addObject:@{ @"id" : p.productIdentifier, @"price" : [f stringFromNumber:p.price] ?: @"" }];
    }
    NSData *json = [NSJSONSerialization dataWithJSONObject:out options:0 error:nil];
    ktEmit(@"store.products", json ? [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] : @"[]");
}

- (void)request:(SKRequest *)request didFailWithError:(NSError *)error {
    ktEmit(@"store.products", @"[]");
}

// --- StoreKit transactions

- (void)paymentQueue:(SKPaymentQueue *)queue updatedTransactions:(NSArray<SKPaymentTransaction *> *)transactions {
    for (SKPaymentTransaction *t in transactions) {
        switch (t.transactionState) {
            case SKPaymentTransactionStatePurchased:
            case SKPaymentTransactionStateRestored: {
                // Restored transactions carry a new id; the product is what counts.
                NSString *token = t.transactionIdentifier ?: [[NSUUID UUID] UUIDString];
                self.open[token] = t;
                NSDictionary *j = @{ @"ids" : @[ t.payment.productIdentifier ], @"token" : token, @"acknowledged" : @NO };
                NSData *json = [NSJSONSerialization dataWithJSONObject:j options:0 error:nil];
                ktEmit(@"store.purchase", [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding]);
                break;
            }
            case SKPaymentTransactionStateFailed:
                if (t.error.code == SKErrorPaymentCancelled) ktEmit(@"store.cancel", @"");
                else ktEmit(@"store.error", [NSString stringWithFormat:@"%ld", (long)t.error.code]);
                [queue finishTransaction:t];
                break;
            case SKPaymentTransactionStateDeferred:
                // Ask to Buy: a parent has to approve; it comes back later as Purchased.
                ktEmit(@"store.pending", @"");
                break;
            case SKPaymentTransactionStatePurchasing:
            default:
                break;
        }
    }
}

- (void)paymentQueueRestoreCompletedTransactionsFinished:(SKPaymentQueue *)queue {
    ktEmit(@"store.restored", @"1");
}

- (void)paymentQueue:(SKPaymentQueue *)queue restoreCompletedTransactionsFailedWithError:(NSError *)error {
    ktEmit(@"store.restored", @"0");
}

@end

// ------------------------------------------------------------------ bridge

@implementation KtPlatform

#pragma mark ads

/** Ads start once: UMP consent (EEA/UK), then Apple's tracking prompt, then the SDK. */
static void ktStartAds(void) {
    void (^start)(void) = ^{
        if (!UMPConsentInformation.sharedInstance.canRequestAds) {
            ktEmit(@"ads.ready", @"0");
            return;
        }
        [GADMobileAds.sharedInstance startWithCompletionHandler:^(GADInitializationStatus *status) {
            ktEmit(@"ads.ready", @"1");
        }];
    };
    if (@available(iOS 14, *)) {
        if (ATTrackingManager.trackingAuthorizationStatus == ATTrackingManagerAuthorizationStatusNotDetermined) {
            // Ads are shown either way; a "no" only makes them non-personalised.
            [ATTrackingManager requestTrackingAuthorizationWithCompletionHandler:^(ATTrackingManagerAuthorizationStatus s) {
                ktOnMain(start);
            }];
            return;
        }
    }
    start();
}

+ (void)initAds {
    ktOnMain(^{
        UMPRequestParameters *params = [[UMPRequestParameters alloc] init];
        [UMPConsentInformation.sharedInstance
            requestConsentInfoUpdateWithParameters:params
                                 completionHandler:^(NSError *error) {
                                     if (error) {
                                         ktOnMain(^{ ktStartAds(); });
                                         return;
                                     }
                                     ktOnMain(^{
                                         [UMPConsentForm loadAndPresentIfRequiredFromViewController:ktRootViewController()
                                                                                  completionHandler:^(NSError *formError) {
                                                                                      ktOnMain(^{ ktStartAds(); });
                                                                                  }];
                                     });
                                 }];
    });
}

+ (void)loadRewarded:(NSString *)unit {
    ktOnMain(^{
        [GADRewardedAd loadWithAdUnitID:unit
                                request:[GADRequest request]
                      completionHandler:^(GADRewardedAd *ad, NSError *error) {
                          if (error || !ad) {
                              ktState().rewarded = nil;
                              ktEmit(@"ads.rewardedFailed", error.localizedDescription ?: @"");
                              return;
                          }
                          ad.fullScreenContentDelegate = ktState();
                          ktState().rewarded = ad;
                          ktEmit(@"ads.rewardedLoaded", @"");
                      }];
    });
}

+ (BOOL)rewardedReady {
    return ktState().rewarded != nil;
}

+ (void)showRewarded {
    ktOnMain(^{
        KtPlatformDelegate *s = ktState();
        GADRewardedAd *ad = s.rewarded;
        if (!ad) {
            ktEmit(@"ads.rewardedDone", @"0");
            return;
        }
        s.rewarded = nil;
        s.earned = NO;
        [ad presentFromRootViewController:ktRootViewController()
                 userDidEarnRewardHandler:^{
                     ktState().earned = YES;
                 }];
    });
}

+ (void)loadInterstitial:(NSString *)unit {
    ktOnMain(^{
        [GADInterstitialAd loadWithAdUnitID:unit
                                    request:[GADRequest request]
                          completionHandler:^(GADInterstitialAd *ad, NSError *error) {
                              if (error || !ad) {
                                  ktState().interstitial = nil;
                                  ktEmit(@"ads.interstitialFailed", error.localizedDescription ?: @"");
                                  return;
                              }
                              ad.fullScreenContentDelegate = ktState();
                              ktState().interstitial = ad;
                              ktEmit(@"ads.interstitialLoaded", @"");
                          }];
    });
}

+ (void)showInterstitial {
    ktOnMain(^{
        KtPlatformDelegate *s = ktState();
        GADInterstitialAd *ad = s.interstitial;
        if (!ad) {
            ktEmit(@"ads.interstitialDone", @"0");
            return;
        }
        s.interstitial = nil;
        [ad presentFromRootViewController:ktRootViewController()];
    });
}

+ (void)loadRewardedInterstitial:(NSString *)unit {
    ktOnMain(^{
        [GADRewardedInterstitialAd loadWithAdUnitID:unit
                                            request:[GADRequest request]
                                  completionHandler:^(GADRewardedInterstitialAd *ad, NSError *error) {
                                      if (error || !ad) {
                                          ktState().rewardedInterstitial = nil;
                                          return;
                                      }
                                      ad.fullScreenContentDelegate = ktState();
                                      ktState().rewardedInterstitial = ad;
                                  }];
    });
}

+ (BOOL)rewardedInterstitialReady {
    return ktState().rewardedInterstitial != nil;
}

+ (void)showRewardedInterstitial {
    ktOnMain(^{
        KtPlatformDelegate *s = ktState();
        GADRewardedInterstitialAd *ad = s.rewardedInterstitial;
        if (!ad) {
            ktEmit(@"ads.riDone", @"0");
            return;
        }
        s.rewardedInterstitial = nil;
        s.riEarned = NO;
        [ad presentFromRootViewController:ktRootViewController()
                 userDidEarnRewardHandler:^{
                     ktState().riEarned = YES;
                 }];
    });
}

#pragma mark purchases

+ (void)initStore {
    ktOnMain(^{
        KtPlatformDelegate *s = ktState();
        if (!s.observing) {
            // Unfinished transactions (the app died before granting) are delivered again now.
            [SKPaymentQueue.defaultQueue addTransactionObserver:s];
            s.observing = YES;
        }
        ktEmit(@"store.ready", SKPaymentQueue.canMakePayments ? @"1" : @"0");
    });
}

+ (void)queryProducts:(NSString *)csv {
    ktOnMain(^{
        NSMutableSet *ids = [NSMutableSet set];
        for (NSString *id_ in [csv componentsSeparatedByString:@","]) {
            if (id_.length) [ids addObject:id_];
        }
        KtPlatformDelegate *s = ktState();
        s.request = [[SKProductsRequest alloc] initWithProductIdentifiers:ids];
        s.request.delegate = s;
        [s.request start];
    });
}

+ (void)purchase:(NSString *)productId {
    ktOnMain(^{
        SKProduct *p = ktState().products[productId];
        if (!p) {
            ktEmit(@"store.error", @"unknown");
            return;
        }
        [SKPaymentQueue.defaultQueue addPayment:[SKPayment paymentWithProduct:p]];
    });
}

/**
 * Apple's "Restore Purchases": re-delivers the non-consumable (kt_noads).
 * Unfinished consumables come back by themselves through the observer.
 */
+ (void)restore {
    ktOnMain(^{
        [SKPaymentQueue.defaultQueue restoreCompletedTransactions];
    });
}

/** The game granted the item: finish the transaction (consumables can be bought again). */
+ (void)consume:(NSString *)token {
    ktOnMain(^{
        KtPlatformDelegate *s = ktState();
        SKPaymentTransaction *t = s.open[token];
        if (!t) return;
        [s.open removeObjectForKey:token];
        [SKPaymentQueue.defaultQueue finishTransaction:t];
    });
}

+ (void)acknowledge:(NSString *)token {
    [self consume:token];
}

#pragma mark review, share, links

+ (void)requestReview {
    ktOnMain(^{
        UIWindowScene *scene = nil;
        for (UIScene *sc in UIApplication.sharedApplication.connectedScenes) {
            if ([sc isKindOfClass:UIWindowScene.class] && sc.activationState == UISceneActivationStateForegroundActive) {
                scene = (UIWindowScene *)sc;
                break;
            }
        }
        if (scene) [SKStoreReviewController requestReviewInScene:scene];
    });
}

+ (void)share:(NSString *)text {
    ktOnMain(^{
        UIViewController *vc = ktRootViewController();
        UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:@[ text ?: @"" ] applicationActivities:nil];
        // iPad shows the sheet as a popover and needs an anchor.
        sheet.popoverPresentationController.sourceView = vc.view;
        sheet.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(vc.view.bounds), CGRectGetMidY(vc.view.bounds), 1, 1);
        sheet.popoverPresentationController.permittedArrowDirections = 0;
        [vc presentViewController:sheet animated:YES completion:nil];
    });
}

+ (BOOL)isPc {
    return NO;
}

+ (BOOL)handleURL:(NSURL *)url {
    if (![url.scheme isEqualToString:@"kafatenisi"] || ![url.host isEqualToString:@"room"]) return NO;
    NSString *code = url.lastPathComponent;
    NSRegularExpression *re = [NSRegularExpression regularExpressionWithPattern:@"^\\d{4}$" options:0 error:nil];
    if (!code || [re numberOfMatchesInString:code options:0 range:NSMakeRange(0, code.length)] != 1) return NO;
    KtPlatformDelegate *s = ktState();
    s.pendingRoom = code;
    if (s.linkReady) [self flushLink];
    return YES;
}

+ (void)flushLink {
    KtPlatformDelegate *s = ktState();
    s.linkReady = YES;
    if (!s.pendingRoom) return;
    NSString *code = s.pendingRoom;
    s.pendingRoom = nil;
    ktEmit(@"link.room", code);
}

@end
