package expo.modules.usagemonitor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

private const val TAG = "DoomGuard"

/**
 * Restarts the AppMonitorService after device reboot if the app blocker
 * was enabled before the device was shut down.
 */
class BootCompletedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED) return

    val prefs = context.getSharedPreferences(
      UsageMonitorModule.PREFS_NAME,
      Context.MODE_PRIVATE
    )
    val blockerEnabled = prefs.getBoolean(UsageMonitorModule.KEY_BLOCKER_ENABLED, false)
    if (!blockerEnabled) {
      Log.d(TAG, "BootCompletedReceiver: blocker not enabled, skipping")
      return
    }

    Log.d(TAG, "BootCompletedReceiver: restarting monitoring service")
    val serviceIntent = Intent(context, AppMonitorService::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.startForegroundService(serviceIntent)
    } else {
      context.startService(serviceIntent)
    }
  }
}
