#import <Foundation/Foundation.h>

/**
 * iOS side of ads (AdMob + UMP consent + App Tracking Transparency), purchases
 * (StoreKit), the in-app review, sharing and room links for the TypeScript layer
 * (assets/scripts/platform/native.ts). Same method names and events as the
 * Android KtPlatform.java, so the game code does not care which one runs.
 * Called from JS with native.reflection.callStaticMethod('KtPlatform', 'name:', arg).
 * Every result goes back to JS as window.ktNative(event, payload) on the game thread.
 */
@interface KtPlatform : NSObject

// ads
+ (void)initAds;
+ (void)loadRewarded:(NSString *)unit;
+ (BOOL)rewardedReady;
+ (void)showRewarded;
+ (void)loadInterstitial:(NSString *)unit;
+ (void)showInterstitial;
+ (void)loadRewardedInterstitial:(NSString *)unit;
+ (BOOL)rewardedInterstitialReady;
+ (void)showRewardedInterstitial;

// purchases
+ (void)initStore;
+ (void)queryProducts:(NSString *)csv;
+ (void)purchase:(NSString *)productId;
+ (void)restore;
+ (void)consume:(NSString *)token;
+ (void)acknowledge:(NSString *)token;

// review, share, links
+ (void)requestReview;
+ (void)share:(NSString *)text;
+ (BOOL)isPc;
+ (void)flushLink;
/** kafatenisi://room/1234 from the invite page (AppDelegate). Returns YES if it was ours. */
+ (BOOL)handleURL:(NSURL *)url;

@end
