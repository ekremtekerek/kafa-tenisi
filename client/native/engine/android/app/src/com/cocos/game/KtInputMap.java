package com.cocos.game;

import android.app.Activity;
import android.view.KeyEvent;

import androidx.annotation.NonNull;

import com.google.android.libraries.play.games.inputmapping.Input;
import com.google.android.libraries.play.games.inputmapping.InputMappingClient;
import com.google.android.libraries.play.games.inputmapping.InputMappingProvider;
import com.google.android.libraries.play.games.inputmapping.datamodel.InputAction;
import com.google.android.libraries.play.games.inputmapping.datamodel.InputControls;
import com.google.android.libraries.play.games.inputmapping.datamodel.InputEnums;
import com.google.android.libraries.play.games.inputmapping.datamodel.InputGroup;
import com.google.android.libraries.play.games.inputmapping.datamodel.InputIdentifier;
import com.google.android.libraries.play.games.inputmapping.datamodel.InputMap;
import com.google.android.libraries.play.games.inputmapping.datamodel.MouseSettings;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * Google Play Games on PC: the controls card players open with Shift+Tab
 * (Input SDK). Mirrors GameRoot.setKey in the TypeScript layer; keep them in
 * sync. Labels follow the device language (Turkish or English).
 */
final class KtInputMap implements InputMappingProvider {
    private static final String VERSION = "1.0.0";

    /** Google Play Games on PC sets this feature on its Android runtime. */
    static boolean isPc(Activity a) {
        return a.getPackageManager().hasSystemFeature("com.google.android.play.feature.HPE_EXPERIENCE");
    }

    static void register(Activity a) {
        if (!isPc(a)) return;
        InputMappingClient client = Input.getInputMappingClient(a);
        client.setInputMappingProvider(new KtInputMap());
    }

    static void unregister(Activity a) {
        if (!isPc(a)) return;
        Input.getInputMappingClient(a).clearInputMappingProvider();
    }

    private static InputAction action(String label, long id, Integer... keys) {
        return InputAction.create(label, id,
                InputControls.create(Arrays.asList(keys), Collections.emptyList()),
                InputEnums.REMAP_OPTION_DISABLED);
    }

    @NonNull
    @Override
    public InputMap onProvideInputMap() {
        boolean tr = "tr".equals(Locale.getDefault().getLanguage());
        List<InputAction> match = Arrays.asList(
                action(tr ? "Sola koş" : "Run left", 1, KeyEvent.KEYCODE_A, KeyEvent.KEYCODE_DPAD_LEFT),
                action(tr ? "Sağa koş" : "Run right", 2, KeyEvent.KEYCODE_D, KeyEvent.KEYCODE_DPAD_RIGHT),
                action(tr ? "Zıpla" : "Jump", 3, KeyEvent.KEYCODE_W, KeyEvent.KEYCODE_DPAD_UP),
                action(tr ? "Sert vuruş" : "Power shot", 4, KeyEvent.KEYCODE_SPACE, KeyEvent.KEYCODE_S),
                action(tr ? "Lob" : "Lob", 5, KeyEvent.KEYCODE_E, KeyEvent.KEYCODE_L),
                action(tr ? "1. süper güç" : "Super power 1", 6, KeyEvent.KEYCODE_Q, KeyEvent.KEYCODE_1),
                action(tr ? "2. süper güç" : "Super power 2", 7, KeyEvent.KEYCODE_R, KeyEvent.KEYCODE_2));
        List<InputAction> menu = Collections.singletonList(
                action(tr ? "Duraklat" : "Pause", 8, KeyEvent.KEYCODE_ESCAPE));
        return InputMap.create(
                Arrays.asList(
                        InputGroup.create(tr ? "Maç" : "Match", match, 1, InputEnums.REMAP_OPTION_DISABLED),
                        InputGroup.create(tr ? "Oyun" : "Game", menu, 2, InputEnums.REMAP_OPTION_DISABLED)),
                MouseSettings.create(false, false),
                InputIdentifier.create(VERSION, 1),
                InputEnums.REMAP_OPTION_DISABLED,
                Collections.emptyList());
    }
}
