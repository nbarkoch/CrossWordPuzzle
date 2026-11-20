package com.crosswordpuzzle

import android.content.Context
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

    // Tablet zoom for native views (e.g. ads), see TabletZoom.
    override fun attachBaseContext(newBase: Context) = super.attachBaseContext(TabletZoom.wrap(newBase))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(null)
        val window = window
        window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION)
        window.navigationBarColor = Color.parseColor("#6F54FBFF")
        window.decorView.systemUiVisibility =
            (View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY)
    }

    override fun getMainComponentName(): String = "CrossWordPuzzle"

    override fun createReactActivityDelegate(): ReactActivityDelegate =
        DefaultReactActivityDelegate(this, mainComponentName, true)
}
