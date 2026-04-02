package expo.modules.usagemonitor

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

private const val TAG = "DoomGuard"

/**
 * Foreground service that polls UsageStatsManager to detect when a
 * blocked app (default: Instagram) is in the foreground while the
 * user has not completed today's Bible reading.
 *
 * When a blocked app is detected → launches DoomGuard to the front.
 */
class AppMonitorService : Service() {

  private val handler = Handler(Looper.getMainLooper())
  private var polling = false

  private val pollRunnable = object : Runnable {
    override fun run() {
      if (!polling) return
      checkForegroundApp()
      handler.postDelayed(this, POLL_INTERVAL_MS)
    }
  }

  override fun onCreate() {
    super.onCreate()
    isRunning = true
    createNotificationChannel()
    startForeground(NOTIFICATION_ID, buildNotification())
    Log.d(TAG, "Service onCreate — foreground service started")
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    Log.d(TAG, "Service onStartCommand — polling=$polling")
    if (!polling) {
      polling = true
      handler.post(pollRunnable)
    }
    return START_STICKY
  }

  override fun onDestroy() {
    Log.d(TAG, "Service onDestroy")
    polling = false
    handler.removeCallbacks(pollRunnable)
    removeOverlay()
    isRunning = false
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  // ── Core logic ──────────────────────────────────────────

  private fun checkForegroundApp() {
    val readingDone = isReadingComplete()
    val foreground = getForegroundPackage()
    val blocked = getBlockedPackages()

    Log.d(TAG, "poll: foreground=$foreground readingDone=$readingDone blocked=$blocked ownPkg=$packageName")

    // Remove overlay if reading is done or user is back in DoomGuard or non-blocked app
    if (readingDone) {
      removeOverlay()
      return
    }
    if (foreground == null) {
      Log.d(TAG, "poll: no foreground app detected")
      return
    }
    if (foreground == packageName) {
      removeOverlay()
      return
    }

    if (foreground in blocked) {
      Log.d(TAG, "poll: BLOCKING $foreground — showing overlay")
      launchDoomGuard()
    } else {
      // User navigated away from blocked app (e.g. to home screen)
      removeOverlay()
    }
  }

  private fun isReadingComplete(): Boolean {
    val prefs = getSharedPreferences(UsageMonitorModule.PREFS_NAME, Context.MODE_PRIVATE)
    val completeDate = prefs.getString(UsageMonitorModule.KEY_COMPLETE_DATE, null)
      ?: return false
    return completeDate == todayIso()
  }

  private fun getBlockedPackages(): Set<String> {
    val prefs = getSharedPreferences(UsageMonitorModule.PREFS_NAME, Context.MODE_PRIVATE)
    return prefs.getStringSet(
      UsageMonitorModule.KEY_BLOCKED_PACKAGES,
      UsageMonitorModule.DEFAULT_BLOCKED
    ) ?: UsageMonitorModule.DEFAULT_BLOCKED
  }

  private fun getForegroundPackage(): String? {
    val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
      ?: return null
    val now = System.currentTimeMillis()

    // Use UsageEvents API for accurate real-time foreground detection.
    // queryUsageStats with INTERVAL_DAILY returns aggregated stats whose
    // lastTimeUsed is unreliable for detecting the *current* foreground app.
    val events = usm.queryEvents(now - QUERY_WINDOW_MS, now) ?: return null
    val event = android.app.usage.UsageEvents.Event()
    var lastForegroundPkg: String? = null
    var lastForegroundTime = 0L

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      // MOVE_TO_FOREGROUND (1) = app became visible
      if (event.eventType == android.app.usage.UsageEvents.Event.MOVE_TO_FOREGROUND) {
        if (event.timeStamp > lastForegroundTime) {
          lastForegroundTime = event.timeStamp
          lastForegroundPkg = event.packageName
        }
      }
    }

    Log.d(TAG, "getForeground: lastPkg=$lastForegroundPkg lastTime=$lastForegroundTime age=${now - lastForegroundTime}ms")
    return lastForegroundPkg
  }

  private var overlayView: View? = null

  private fun launchDoomGuard() {
    // Show a full-screen overlay window that blocks the app underneath.
    // This uses SYSTEM_ALERT_WINDOW which draws on top of everything
    // without needing to launch an activity (which Android 10+ blocks).
    if (!Settings.canDrawOverlays(this)) {
      Log.e(TAG, "launchDoomGuard: SYSTEM_ALERT_WINDOW permission not granted!")
      return
    }

    if (overlayView != null) {
      Log.d(TAG, "launchDoomGuard: overlay already showing")
      return
    }

    try {
      val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager

      val params = WindowManager.LayoutParams(
        WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.MATCH_PARENT,
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
          WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else
          @Suppress("DEPRECATION")
          WindowManager.LayoutParams.TYPE_SYSTEM_ALERT,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
          WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
          WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.OPAQUE
      )
      params.gravity = Gravity.CENTER

      // Pick a random inspirational quote
      val quote = QUOTES.random()

      // Load Noto Serif font (same as Bible chapter text)
      val serif = try {
        Typeface.createFromAsset(assets, "fonts/NotoSerif-Regular.ttf")
      } catch (_: Exception) {
        Typeface.SERIF
      }
      val serifBold = try {
        Typeface.createFromAsset(assets, "fonts/NotoSerif-Bold.ttf")
      } catch (_: Exception) {
        Typeface.create(Typeface.SERIF, Typeface.BOLD)
      }
      val serifBoldItalic = try {
        Typeface.createFromAsset(assets, "fonts/NotoSerif-BoldItalic.ttf")
      } catch (_: Exception) {
        Typeface.create(Typeface.SERIF, Typeface.BOLD_ITALIC)
      }

      val dp = { value: Int ->
        TypedValue.applyDimension(
          TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics
        ).toInt()
      }

      // Build overlay UI — minimalistic, centered
      val layout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setBackgroundColor(Color.parseColor("#121010"))
        setPadding(dp(40), dp(80), dp(40), dp(80))
      }

      // Quote text (italic serif)
      val quoteView = TextView(this).apply {
        text = "\u201C${quote.text}\u201D"
        typeface = serifBoldItalic
        setTextColor(Color.parseColor("#C4A97D"))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
        gravity = Gravity.CENTER
        setLineSpacing(0f, 1.4f)
        setPadding(0, 0, 0, dp(12))
      }

      // Quote reference
      val refView = TextView(this).apply {
        text = "\u2014 ${quote.ref}"
        typeface = serif
        setTextColor(Color.parseColor("#8B7D6B"))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        gravity = Gravity.CENTER
        setPadding(0, 0, 0, dp(48))
      }

      // Divider line
      val divider = View(this).apply {
        setBackgroundColor(Color.parseColor("#2D2620"))
        layoutParams = LinearLayout.LayoutParams(dp(40), dp(1)).apply {
          gravity = Gravity.CENTER
          bottomMargin = dp(32)
        }
      }

      // Prompt
      val prompt = TextView(this).apply {
        text = "Complete your reading first"
        typeface = serifBold
        setTextColor(Color.parseColor("#E8E0D4"))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
        gravity = Gravity.CENTER
        setPadding(0, 0, 0, dp(32))
      }

      // Open DoomGuard button
      val button = TextView(this).apply {
        text = "Open DoomGuard"
        typeface = serifBold
        setTextColor(Color.parseColor("#C4A97D"))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
        gravity = Gravity.CENTER
        setPadding(dp(32), dp(14), dp(32), dp(14))
        setOnClickListener {
          removeOverlay()
          val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
          }
          if (launchIntent != null) {
            startActivity(launchIntent)
          }
        }
      }

      // Make the button clickable — need to update flags
      params.flags = WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN

      layout.addView(quoteView)
      layout.addView(refView)
      layout.addView(divider)
      layout.addView(prompt)
      layout.addView(button)

      wm.addView(layout, params)
      overlayView = layout
      Log.d(TAG, "launchDoomGuard: overlay shown")
    } catch (e: Exception) {
      Log.e(TAG, "launchDoomGuard: overlay failed: ${e.message}")
    }
  }

  private fun removeOverlay() {
    overlayView?.let { view ->
      try {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        wm.removeView(view)
        Log.d(TAG, "removeOverlay: overlay removed")
      } catch (e: Exception) {
        Log.e(TAG, "removeOverlay: failed: ${e.message}")
      }
      overlayView = null
    }
  }

  // ── Notification (required for foreground service) ──────

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        "DoomGuard Monitor",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Monitors app usage to help you stay focused"
        setShowBadge(false)
      }
      val nm = getSystemService(NotificationManager::class.java)
      nm.createNotificationChannel(channel)
    }
  }

  private fun buildNotification(): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val pendingIntent = PendingIntent.getActivity(
      this, 0, launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }

    return builder
      .setContentTitle("DoomGuard active")
      .setContentText("Protecting you from distractions")
      .setSmallIcon(android.R.drawable.ic_lock_lock)
      .setContentIntent(pendingIntent)
      .setOngoing(true)
      .build()
  }

  // ── Helpers ─────────────────────────────────────────────

  private fun todayIso(): String {
    val cal = java.util.Calendar.getInstance()
    return String.format(
      "%04d-%02d-%02d",
      cal.get(java.util.Calendar.YEAR),
      cal.get(java.util.Calendar.MONTH) + 1,
      cal.get(java.util.Calendar.DAY_OF_MONTH)
    )
  }

  private data class Quote(val text: String, val ref: String)

  companion object {
    var isRunning = false
      private set

    private const val POLL_INTERVAL_MS = 1000L
    private const val QUERY_WINDOW_MS = 60_000L
    private const val RECENT_THRESHOLD_MS = 5_000L
    private const val NOTIFICATION_ID = 9001
    private const val CHANNEL_ID = "doomguard_monitor"

    private val QUOTES = listOf(
      Quote("Your word is a lamp to my feet and a light to my path.", "Psalm 119:105"),
      Quote("Be still, and know that I am God.", "Psalm 46:10"),
      Quote("I can do all things through Christ who strengthens me.", "Philippians 4:13"),
      Quote("Trust in the Lord with all your heart, and lean not on your own understanding.", "Proverbs 3:5"),
      Quote("The Lord is my shepherd; I shall not want.", "Psalm 23:1"),
      Quote("For where your treasure is, there your heart will be also.", "Matthew 6:21"),
      Quote("Set your minds on things above, not on earthly things.", "Colossians 3:2"),
      Quote("Come to me, all you who are weary and burdened, and I will give you rest.", "Matthew 11:28"),
      Quote("Do not conform to the pattern of this world, but be transformed by the renewing of your mind.", "Romans 12:2"),
      Quote("But seek first his kingdom and his righteousness, and all these things will be given to you.", "Matthew 6:33"),
      Quote("The grass withers and the flowers fall, but the word of our God endures forever.", "Isaiah 40:8"),
      Quote("Be strong and courageous. Do not be afraid; do not be discouraged.", "Joshua 1:9"),
      Quote("Create in me a pure heart, O God, and renew a steadfast spirit within me.", "Psalm 51:10"),
      Quote("Let us not become weary in doing good, for at the proper time we will reap a harvest.", "Galatians 6:9"),
      Quote("Above all else, guard your heart, for everything you do flows from it.", "Proverbs 4:23"),
    )
  }
}
