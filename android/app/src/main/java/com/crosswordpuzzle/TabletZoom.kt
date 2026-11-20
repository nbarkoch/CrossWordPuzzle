package com.crosswordpuzzle

import android.content.Context
import android.content.res.Configuration
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The UI is designed in phone dp, which look tiny on a tablet. So on tablets
 * the app's density is raised and Android draws everything bigger. Phones are
 * never zoomed. iOS counterpart: TabletZoom.swift.
 */
object TabletZoom {
    private const val PHONE_SHORT_DP = 393f // iPhone 15/16
    private const val PHONE_LONG_DP = 852f
    private const val MAX_ZOOM = 1.6f
    private const val TABLET_MIN_DP = 600f
    private const val RN_METRICS = "com.facebook.react.uimanager.DisplayMetricsHolder"

    private var zoomed = false

    /** Use in attachBaseContext: returns [base] with the zoomed density on tablets. */
    fun wrap(base: Context): Context {
        val config = base.resources.configuration
        val shortSide = config.smallestScreenWidthDp.toFloat() // same in both orientations
        val longSide = max(config.screenWidthDp, config.screenHeightDp).toFloat()
        if (shortSide < TABLET_MIN_DP) return base
        val zoom = min(MAX_ZOOM, min(shortSide / PHONE_SHORT_DP, longSide / PHONE_LONG_DP))
        if (zoom <= 1f) return base
        zoomed = true
        val override = Configuration().apply { densityDpi = (config.densityDpi * zoom).roundToInt() }
        return base.createConfigurationContext(override)
    }

    /**
     * React Native 0.85 reads density from the physical display via the
     * WindowManager, and falls back to the app's (zoomed) metrics when that
     * lookup fails. True = hide the WindowManager from that one caller.
     * On RN 0.89+, enable useWindowDensityForDisplayMetricsAndroid instead.
     */
    fun hidesWindowManager(name: String): Boolean =
        zoomed && name == Context.WINDOW_SERVICE &&
            Thread.currentThread().stackTrace.any { it.className == RN_METRICS }
}
