package com.crosswordpuzzle

import android.app.Application
import android.content.Context
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.modules.i18nmanager.I18nUtil

class MainApplication : Application(), ReactApplication {

    // Tablet zoom, see TabletZoom.
    override fun attachBaseContext(base: Context) = super.attachBaseContext(TabletZoom.wrap(base))
    override fun getSystemService(name: String): Any? =
        if (TabletZoom.hidesWindowManager(name)) null else super.getSystemService(name)

    override val reactHost: ReactHost by lazy {
        getDefaultReactHost(
            context = applicationContext,
            packageList = PackageList(this).packages,
        )
    }

    override fun onCreate() {
        super.onCreate()
        val sharedI18nUtilInstance = I18nUtil.getInstance()
        sharedI18nUtilInstance.forceRTL(this, false)
        sharedI18nUtilInstance.allowRTL(this, false)
        loadReactNative(this)
    }
}
