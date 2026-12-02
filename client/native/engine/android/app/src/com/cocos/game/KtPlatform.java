package com.cocos.game;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Log;

import androidx.annotation.NonNull;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.cocos.lib.CocosHelper;
import com.cocos.lib.CocosJavascriptJavaBridge;
import com.cocos.lib.GlobalObject;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAd;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAdLoadCallback;
import com.google.android.gms.games.PlayGames;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Native side of ads (AdMob + UMP consent), purchases (Play Billing), Play Games
 * (achievements, leaderboards), the in-app review, sharing and room links for the
 * TypeScript layer (assets/scripts/platform/native.ts). Every result goes back
 * to JS as window.ktNative(event, payloadJson) on the game thread.
 * Called from JS with native.reflection.callStaticMethod: keep (proguard).
 */
public final class KtPlatform {
    private static final String TAG = "KtPlatform";
    private static RewardedAd rewarded;
    private static InterstitialAd interstitial;
    private static boolean earned;
    private static BillingClient billing;
    private static final Map<String, ProductDetails> products = new HashMap<>();

    private KtPlatform() {}

    private static Activity act() {
        return GlobalObject.getActivity();
    }

    /** Sends an event to JS (game thread). */
    private static void emit(final String event, final String payload) {
        CocosHelper.runOnGameThread(() -> CocosJavascriptJavaBridge.evalString(
                "window.ktNative && window.ktNative(" + JSONObject.quote(event) + "," + JSONObject.quote(payload == null ? "" : payload) + ")"));
    }

    // ------------------------------------------------------------ ads

    /** UMP consent (EEA/UK) first, then the Mobile Ads SDK. Emits ads.ready. */
    public static void initAds() {
        final Activity a = act();
        a.runOnUiThread(() -> {
            ConsentInformation ci = UserMessagingPlatform.getConsentInformation(a);
            ci.requestConsentInfoUpdate(a, new ConsentRequestParameters.Builder().build(),
                    () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(a, err -> startAds(a, ci)),
                    err -> startAds(a, ci));
        });
    }

    private static void startAds(Activity a, ConsentInformation ci) {
        if (!ci.canRequestAds()) {
            emit("ads.ready", "0");
            return;
        }
        MobileAds.initialize(a, status -> emit("ads.ready", "1"));
    }

    public static void loadRewarded(final String unit) {
        final Activity a = act();
        a.runOnUiThread(() -> RewardedAd.load(a, unit, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override
            public void onAdLoaded(@NonNull RewardedAd ad) {
                rewarded = ad;
                emit("ads.rewardedLoaded", "");
            }

            @Override
            public void onAdFailedToLoad(@NonNull LoadAdError e) {
                rewarded = null;
                emit("ads.rewardedFailed", e.getMessage());
            }
        }));
    }

    public static boolean rewardedReady() {
        return rewarded != null;
    }

    /** Shows the loaded rewarded ad; emits ads.rewardedDone with "1" if earned. */
    public static void showRewarded() {
        final Activity a = act();
        a.runOnUiThread(() -> {
            final RewardedAd ad = rewarded;
            if (ad == null) {
                emit("ads.rewardedDone", "0");
                return;
            }
            rewarded = null;
            earned = false;
            ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                @Override
                public void onAdDismissedFullScreenContent() {
                    emit("ads.rewardedDone", earned ? "1" : "0");
                }

                @Override
                public void onAdFailedToShowFullScreenContent(@NonNull AdError e) {
                    emit("ads.rewardedDone", "0");
                }
            });
            ad.show(a, item -> earned = true);
        });
    }

    public static void loadInterstitial(final String unit) {
        final Activity a = act();
        a.runOnUiThread(() -> InterstitialAd.load(a, unit, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override
            public void onAdLoaded(@NonNull InterstitialAd ad) {
                interstitial = ad;
                emit("ads.interstitialLoaded", "");
            }

            @Override
            public void onAdFailedToLoad(@NonNull LoadAdError e) {
                interstitial = null;
                emit("ads.interstitialFailed", e.getMessage());
            }
        }));
    }

    /** Shows the interstitial if one is loaded; emits ads.interstitialDone either way. */
    public static void showInterstitial() {
        final Activity a = act();
        a.runOnUiThread(() -> {
            final InterstitialAd ad = interstitial;
            if (ad == null) {
                emit("ads.interstitialDone", "0");
                return;
            }
            interstitial = null;
            ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                @Override
                public void onAdDismissedFullScreenContent() {
                    emit("ads.interstitialDone", "1");
                }

                @Override
                public void onAdFailedToShowFullScreenContent(@NonNull AdError e) {
                    emit("ads.interstitialDone", "0");
                }
            });
            ad.show(a);
        });
    }

    // Rewarded interstitial: shown after the game's own intro screen (opt-out), rewards on completion.
    private static RewardedInterstitialAd rewardedInterstitial;
    private static boolean riEarned;

    public static void loadRewardedInterstitial(final String unit) {
        final Activity a = act();
        a.runOnUiThread(() -> RewardedInterstitialAd.load(a, unit, new AdRequest.Builder().build(), new RewardedInterstitialAdLoadCallback() {
            @Override
            public void onAdLoaded(@NonNull RewardedInterstitialAd ad) {
                rewardedInterstitial = ad;
            }

            @Override
            public void onAdFailedToLoad(@NonNull LoadAdError e) {
                rewardedInterstitial = null;
            }
        }));
    }

    public static boolean rewardedInterstitialReady() {
        return rewardedInterstitial != null;
    }

    /** Emits ads.riDone with "1" if the reward was earned. */
    public static void showRewardedInterstitial() {
        final Activity a = act();
        a.runOnUiThread(() -> {
            final RewardedInterstitialAd ad = rewardedInterstitial;
            if (ad == null) {
                emit("ads.riDone", "0");
                return;
            }
            rewardedInterstitial = null;
            riEarned = false;
            ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                @Override
                public void onAdDismissedFullScreenContent() {
                    emit("ads.riDone", riEarned ? "1" : "0");
                }

                @Override
                public void onAdFailedToShowFullScreenContent(@NonNull AdError e) {
                    emit("ads.riDone", "0");
                }
            });
            ad.show(a, item -> riEarned = true);
        });
    }

    // ------------------------------------------------------------ billing

    /** Connects to Play Billing; emits store.ready ("1"/"0"). */
    public static void initStore() {
        final Activity a = act();
        a.runOnUiThread(() -> {
            if (billing == null) {
                billing = BillingClient.newBuilder(a)
                        .setListener((result, purchases) -> {
                            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
                                for (Purchase p : purchases) report(p);
                            } else if (result.getResponseCode() == BillingClient.BillingResponseCode.USER_CANCELED) {
                                emit("store.cancel", "");
                            } else {
                                emit("store.error", String.valueOf(result.getResponseCode()));
                            }
                        })
                        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                        .build();
            }
            if (billing.isReady()) {
                emit("store.ready", "1");
                return;
            }
            billing.startConnection(new BillingClientStateListener() {
                @Override
                public void onBillingSetupFinished(@NonNull BillingResult r) {
                    emit("store.ready", r.getResponseCode() == BillingClient.BillingResponseCode.OK ? "1" : "0");
                }

                @Override
                public void onBillingServiceDisconnected() {
                    emit("store.ready", "0");
                }
            });
        });
    }

    /** Looks up one-time products (comma-separated ids); emits store.products as [{id,price}]. */
    public static void queryProducts(final String csv) {
        if (billing == null || !billing.isReady()) {
            emit("store.products", "[]");
            return;
        }
        List<QueryProductDetailsParams.Product> list = new ArrayList<>();
        for (String id : csv.split(",")) {
            if (id.isEmpty()) continue;
            list.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        }
        billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(list).build(), (r, result) -> {
            java.util.List<ProductDetails> details = result.getProductDetailsList();
            JSONArray out = new JSONArray();
            try {
                for (ProductDetails d : details) {
                    products.put(d.getProductId(), d);
                    ProductDetails.OneTimePurchaseOfferDetails o = d.getOneTimePurchaseOfferDetails();
                    JSONObject j = new JSONObject();
                    j.put("id", d.getProductId());
                    j.put("price", o != null ? o.getFormattedPrice() : "");
                    out.put(j);
                }
            } catch (Exception e) {
                Log.w(TAG, e);
            }
            emit("store.products", out.toString());
        });
    }

    /** Starts the Play purchase sheet for a product looked up before. */
    public static void purchase(final String id) {
        final Activity a = act();
        a.runOnUiThread(() -> {
            ProductDetails d = products.get(id);
            if (billing == null || d == null) {
                emit("store.error", "unknown");
                return;
            }
            List<BillingFlowParams.ProductDetailsParams> p = new ArrayList<>();
            p.add(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).build());
            billing.launchBillingFlow(a, BillingFlowParams.newBuilder().setProductDetailsParamsList(p).build());
        });
    }

    /** Re-reports owned / unfinished purchases (restore, crashed grants). */
    public static void restore() {
        if (billing == null || !billing.isReady()) return;
        billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r, list) -> {
            for (Purchase p : list) report(p);
        });
    }

    private static void report(Purchase p) {
        if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) {
            emit("store.pending", "");
            return;
        }
        try {
            JSONObject j = new JSONObject();
            j.put("ids", new JSONArray(p.getProducts()));
            j.put("token", p.getPurchaseToken());
            j.put("acknowledged", p.isAcknowledged());
            emit("store.purchase", j.toString());
        } catch (Exception e) {
            Log.w(TAG, e);
        }
    }

    /** Consumables: consume after granting (can be bought again). */
    public static void consume(final String token) {
        if (billing == null) return;
        billing.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(token).build(), (r, t) -> {});
    }

    /** Non-consumables: acknowledge after granting (else Play refunds in 3 days). */
    public static void acknowledge(final String token) {
        if (billing == null) return;
        billing.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(), r -> {});
    }

    // ------------------------------------------------------------ Play Games

    private static final int RC_GAMES_UI = 9101;

    /** Play Games signs in by itself on start; emits games.auth ("1"/"0"). */
    public static void initGames() {
        final Activity a = act();
        a.runOnUiThread(() -> PlayGames.getGamesSignInClient(a).isAuthenticated().addOnCompleteListener(t ->
                emit("games.auth", t.isSuccessful() && t.getResult().isAuthenticated() ? "1" : "0")));
    }

    /** Explicit sign-in (the player tapped a Play Games button while signed out). */
    public static void gamesSignIn() {
        final Activity a = act();
        a.runOnUiThread(() -> PlayGames.getGamesSignInClient(a).signIn().addOnCompleteListener(t ->
                emit("games.auth", t.isSuccessful() && t.getResult().isAuthenticated() ? "1" : "0")));
    }

    /** Unlocks one achievement (idempotent on Google's side). */
    public static void unlockAchievement(final String id) {
        final Activity a = act();
        a.runOnUiThread(() -> PlayGames.getAchievementsClient(a).unlock(id));
    }

    /** {"id": leaderboard id, "score": n}: Play keeps the player's best. */
    public static void submitScore(final String json) {
        final Activity a = act();
        a.runOnUiThread(() -> {
            try {
                JSONObject j = new JSONObject(json);
                PlayGames.getLeaderboardsClient(a).submitScore(j.getString("id"), j.getLong("score"));
            } catch (Exception e) {
                Log.w(TAG, e);
            }
        });
    }

    public static void showAchievements() {
        final Activity a = act();
        a.runOnUiThread(() -> PlayGames.getAchievementsClient(a).getAchievementsIntent()
                .addOnSuccessListener(i -> a.startActivityForResult(i, RC_GAMES_UI)));
    }

    public static void showLeaderboards() {
        final Activity a = act();
        a.runOnUiThread(() -> PlayGames.getLeaderboardsClient(a).getAllLeaderboardsIntent()
                .addOnSuccessListener(i -> a.startActivityForResult(i, RC_GAMES_UI)));
    }

    // ------------------------------------------------------------ review, share

    /** Google's in-app review sheet; Play decides whether it actually shows (quota). */
    public static void requestReview() {
        final Activity a = act();
        a.runOnUiThread(() -> {
            final ReviewManager m = ReviewManagerFactory.create(a);
            m.requestReviewFlow().addOnCompleteListener(t -> {
                if (t.isSuccessful()) m.launchReviewFlow(a, t.getResult());
            });
        });
    }

    /** The system share sheet with a text (room invite). */
    public static void share(final String text) {
        final Activity a = act();
        a.runOnUiThread(() -> {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("text/plain");
            i.putExtra(Intent.EXTRA_TEXT, text);
            a.startActivity(Intent.createChooser(i, null));
        });
    }

    /** Running on Google Play Games on PC (keyboard and mouse). */
    public static boolean isPc() {
        return KtInputMap.isPc(act());
    }

    // ------------------------------------------------------------ room links

    private static String pendingRoom;
    private static boolean linkReady;

    /**
     * kafatenisi://room/1234 (from the invite page): remembered until the game
     * listens (flushLink), then sent as link.room. Called by AppActivity.
     */
    public static void onIntent(Intent intent) {
        Uri u = intent == null ? null : intent.getData();
        if (u == null || !"kafatenisi".equals(u.getScheme()) || !"room".equals(u.getHost())) return;
        String code = u.getLastPathSegment();
        if (code == null || !code.matches("\\d{4}")) return;
        intent.setData(null);
        pendingRoom = code;
        if (linkReady) flushLink();
    }

    /** The game is ready for links: sends a pending one now, later ones as they come. */
    public static void flushLink() {
        linkReady = true;
        if (pendingRoom == null) return;
        String code = pendingRoom;
        pendingRoom = null;
        emit("link.room", code);
    }
}
