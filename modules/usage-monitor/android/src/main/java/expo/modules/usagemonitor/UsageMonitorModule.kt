package expo.modules.usagemonitor

import android.app.AppOpsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.provider.Settings
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val TAG = "DoomGuard"

class UsageMonitorModule : Module() {

  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context is null")

  private val prefs
    get() = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  override fun definition() = ModuleDefinition {
    Name("UsageMonitor")

    // ── Permission checks ─────────────────────────────────

    Function("hasUsageStatsPermission") {
      hasUsageStatsPermission()
    }

    Function("openUsageStatsSettings") {
      val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
    }

    Function("canDrawOverlays") {
      Settings.canDrawOverlays(context)
    }

    Function("openOverlaySettings") {
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        android.net.Uri.parse("package:${context.packageName}")
      ).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
    }

    // ── Monitoring control ────────────────────────────────

    Function("startMonitoring") {
      Log.d(TAG, "startMonitoring called, hasPermission=${hasUsageStatsPermission()}")
      if (!hasUsageStatsPermission()) {
        throw Exception("Usage stats permission not granted")
      }
      prefs.edit().putBoolean(KEY_BLOCKER_ENABLED, true).apply()
      val intent = Intent(context, AppMonitorService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
      Log.d(TAG, "startMonitoring — service start intent sent")
    }

    Function("stopMonitoring") {
      prefs.edit().putBoolean(KEY_BLOCKER_ENABLED, false).apply()
      val intent = Intent(context, AppMonitorService::class.java)
      context.stopService(intent)
    }

    Function("isMonitoring") {
      AppMonitorService.isRunning
    }

    // ── Reading state sync (JS → native SharedPreferences) ──

    Function("setReadingComplete") { complete: Boolean ->
      Log.d(TAG, "setReadingComplete: complete=$complete date=${if (complete) todayIso() else "none"}")
      prefs.edit().apply {
        if (complete) {
          putString(KEY_COMPLETE_DATE, todayIso())
        } else {
          remove(KEY_COMPLETE_DATE)
        }
        apply()
      }
    }

    // ── Blocked apps management ───────────────────────────

    Function("getBlockedPackages") {
      prefs.getStringSet(KEY_BLOCKED_PACKAGES, DEFAULT_BLOCKED)?.toList()
        ?: DEFAULT_BLOCKED.toList()
    }

    Function("setBlockedPackages") { packages: List<String> ->
      Log.d(TAG, "setBlockedPackages: $packages")
      prefs.edit()
        .putStringSet(KEY_BLOCKED_PACKAGES, packages.toSet())
        .apply()
    }

    // ── Pending navigation target ───────────────────────────

    Function("getPendingNavTarget") {
      val target = prefs.getString(AppMonitorService.KEY_PENDING_NAV, null)
      // Clear after reading so it only fires once
      if (target != null) {
        prefs.edit().remove(AppMonitorService.KEY_PENDING_NAV).apply()
      }
      target
    }

    // ── Day reset hour ───────────────────────────────────────

    Function("setResetHour") { hour: Int ->
      val clamped = hour.coerceIn(0, 6)
      Log.d(TAG, "setResetHour: $clamped")
      prefs.edit().putInt(KEY_RESET_HOUR, clamped).apply()
    }

    Function("getResetHour") {
      prefs.getInt(KEY_RESET_HOUR, DEFAULT_RESET_HOUR)
    }

    // ── Installed apps list ─────────────────────────────────

    Function("getInstalledApps") {
      val pm = context.packageManager
      val ownPkg = context.packageName

      // Use getInstalledPackages to get ALL packages, then filter to
      // those with a launcher intent (user-visible apps).
      val packages = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.getInstalledPackages(PackageManager.PackageInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        pm.getInstalledPackages(0)
      }

      packages
        .mapNotNull { info ->
          val pkg = info.packageName
          if (pkg == ownPkg) return@mapNotNull null
          // Only include apps that have a launcher activity
          val launchIntent = pm.getLaunchIntentForPackage(pkg) ?: return@mapNotNull null
          val label = info.applicationInfo?.loadLabel(pm)?.toString() ?: pkg
          mapOf("packageName" to pkg, "label" to label)
        }
        .sortedBy { (it["label"] ?: "").lowercase() }
    }
  }

  // ── Helpers ───────────────────────────────────────────────

  private fun hasUsageStatsPermission(): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = appOps.unsafeCheckOpNoThrow(
      AppOpsManager.OPSTR_GET_USAGE_STATS,
      Process.myUid(),
      context.packageName
    )
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun todayIso(): String {
    val cal = java.util.Calendar.getInstance()
    val resetHour = prefs.getInt(KEY_RESET_HOUR, DEFAULT_RESET_HOUR)
    cal.add(java.util.Calendar.HOUR_OF_DAY, -resetHour)
    return String.format(
      "%04d-%02d-%02d",
      cal.get(java.util.Calendar.YEAR),
      cal.get(java.util.Calendar.MONTH) + 1,
      cal.get(java.util.Calendar.DAY_OF_MONTH)
    )
  }

  companion object {
    const val PREFS_NAME = "doomguard_monitor"
    const val KEY_COMPLETE_DATE = "reading_complete_date"
    const val KEY_BLOCKED_PACKAGES = "blocked_packages"
    const val KEY_RESET_HOUR = "reset_hour"
    const val KEY_BLOCKER_ENABLED = "app_blocker_enabled"
    const val DEFAULT_RESET_HOUR = 3
    val DEFAULT_BLOCKED = setOf("com.instagram.android")
  }
}
