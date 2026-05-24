package expo.modules.usagemonitor

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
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
      launchDoomGuard(foreground)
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

  private fun launchDoomGuard(blockedPkg: String) {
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

    val isInstagram = blockedPkg == INSTAGRAM_PACKAGE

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

      val isLandscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE

      // Quote text (italic serif)
      val quoteView = TextView(this).apply {
        text = "\u201C${quote.text}\u201D"
        typeface = serifBoldItalic
        setTextColor(Color.parseColor("#C4A97D"))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isLandscape) 16f else 20f)
        gravity = Gravity.CENTER
        setLineSpacing(0f, 1.4f)
        setPadding(0, 0, 0, dp(12))
      }

      // Quote reference
      val refView = TextView(this).apply {
        text = "\u2014 ${quote.ref} (${quote.version})"
        typeface = serif
        setTextColor(Color.parseColor("#8B7D6B"))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isLandscape) 12f else 14f)
        gravity = Gravity.CENTER
      }

      // Divider line
      val divider = View(this).apply {
        setBackgroundColor(Color.parseColor("#2D2620"))
        layoutParams = LinearLayout.LayoutParams(dp(40), dp(1)).apply {
          gravity = Gravity.CENTER
          bottomMargin = dp(if (isLandscape) 16 else 32)
        }
      }

      // Prompt
      val prompt = TextView(this).apply {
        text = if (isInstagram) "Instagram is available inside DoomGuard"
               else "Complete your reading first"
        typeface = serifBold
        setTextColor(Color.parseColor("#E8E0D4"))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isLandscape) 14f else 16f)
        gravity = Gravity.CENTER
        setPadding(0, 0, 0, dp(if (isLandscape) 16 else 32))
      }

      // Primary action button
      val button = TextView(this).apply {
        text = if (isInstagram) "Open DoomGuard Messages" else "Open DoomGuard"
        typeface = serifBold
        setTextColor(Color.parseColor("#C4A97D"))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isLandscape) 14f else 16f)
        gravity = Gravity.CENTER
        setPadding(dp(32), dp(14), dp(32), dp(14))
        setOnClickListener {
          removeOverlay()
          // Set pending navigation target so JS knows where to go
          if (isInstagram) {
            setPendingNavTarget("instagram")
          }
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

      val rootLayout: View = if (isLandscape) {
        // Landscape: side-by-side — quote on left, action on right
        val leftPanel = LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER
          setPadding(dp(32), dp(24), dp(16), dp(24))
          addView(quoteView)
          addView(refView)
        }

        val rightPanel = LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER
          setPadding(dp(16), dp(24), dp(32), dp(24))
          addView(divider)
          addView(prompt)
          addView(button)
        }

        LinearLayout(this).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER
          setBackgroundColor(Color.parseColor("#121010"))
          val halfWeight = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f)
          addView(leftPanel, halfWeight)
          addView(rightPanel, halfWeight)
        }
      } else {
        // Portrait: single vertical column
        val innerLayout = LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER
          setPadding(dp(40), dp(32), dp(40), dp(32))
          setBackgroundColor(Color.parseColor("#121010"))
          addView(quoteView)
          addView(refView)
          addView(divider)
          addView(prompt)
          addView(button)
        }
        innerLayout
      }

      wm.addView(rootLayout, params)
      overlayView = rootLayout
      Log.d(TAG, "launchDoomGuard: overlay shown (isInstagram=$isInstagram)")
    } catch (e: Exception) {
      Log.e(TAG, "launchDoomGuard: overlay failed: ${e.message}")
    }
  }

  private fun setPendingNavTarget(target: String) {
    getSharedPreferences(UsageMonitorModule.PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_PENDING_NAV, target)
      .apply()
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
    val prefs = getSharedPreferences(UsageMonitorModule.PREFS_NAME, Context.MODE_PRIVATE)
    val resetHour = prefs.getInt(UsageMonitorModule.KEY_RESET_HOUR, UsageMonitorModule.DEFAULT_RESET_HOUR)
    cal.add(java.util.Calendar.HOUR_OF_DAY, -resetHour)
    return String.format(
      "%04d-%02d-%02d",
      cal.get(java.util.Calendar.YEAR),
      cal.get(java.util.Calendar.MONTH) + 1,
      cal.get(java.util.Calendar.DAY_OF_MONTH)
    )
  }

  private data class Quote(val text: String, val ref: String, val version: String)

  companion object {
    var isRunning = false
      private set

    private const val POLL_INTERVAL_MS = 1000L
    private const val QUERY_WINDOW_MS = 60_000L
    private const val RECENT_THRESHOLD_MS = 5_000L
    private const val NOTIFICATION_ID = 9001
    private const val CHANNEL_ID = "doomguard_monitor"
    private const val INSTAGRAM_PACKAGE = "com.instagram.android"
    const val KEY_PENDING_NAV = "pending_nav_target"

    private val QUOTES = listOf(
      // NIV quotes
      Quote("Your word is a lamp for my feet, a light on my path.", "Psalm 119:105", "NIV"),
      Quote("Be still, and know that I am God.", "Psalm 46:10", "NIV"),
      Quote("I can do all this through him who gives me strength.", "Philippians 4:13", "NIV"),
      Quote("Trust in the Lord with all your heart and lean not on your own understanding.", "Proverbs 3:5", "NIV"),
      Quote("The Lord is my shepherd, I lack nothing.", "Psalm 23:1", "NIV"),
      Quote("For where your treasure is, there your heart will be also.", "Matthew 6:21", "NIV"),
      Quote("Set your minds on things above, not on earthly things.", "Colossians 3:2", "NIV"),
      Quote("Come to me, all you who are weary and burdened, and I will give you rest.", "Matthew 11:28", "NIV"),
      Quote("Do not conform to the pattern of this world, but be transformed by the renewing of your mind.", "Romans 12:2", "NIV"),
      Quote("But seek first his kingdom and his righteousness, and all these things will be given to you as well.", "Matthew 6:33", "NIV"),
      Quote("The grass withers and the flowers fall, but the word of our God endures forever.", "Isaiah 40:8", "NIV"),
      Quote("Have I not commanded you? Be strong and courageous. Do not be afraid; do not be discouraged, for the Lord your God will be with you wherever you go.", "Joshua 1:9", "NIV"),
      Quote("Create in me a pure heart, O God, and renew a steadfast spirit within me.", "Psalm 51:10", "NIV"),
      Quote("Let us not become weary in doing good, for at the proper time we will reap a harvest if we do not give up.", "Galatians 6:9", "NIV"),
      Quote("Above all else, guard your heart, for everything you do flows from it.", "Proverbs 4:23", "NIV"),
      Quote("For God so loved the world that he gave his one and only Son, that whoever believes in him shall not perish but have eternal life.", "John 3:16", "NIV"),
      Quote("And we know that in all things God works for the good of those who love him, who have been called according to his purpose.", "Romans 8:28", "NIV"),
      Quote("The Lord himself goes before you and will be with you; he will never leave you nor forsake you. Do not be afraid; do not be discouraged.", "Deuteronomy 31:8", "NIV"),
      Quote("For I know the plans I have for you, declares the Lord, plans to prosper you and not to harm you, plans to give you hope and a future.", "Jeremiah 29:11", "NIV"),
      Quote("He has made everything beautiful in its time. He has also set eternity in the human heart.", "Ecclesiastes 3:11", "NIV"),
      Quote("Do not be anxious about anything, but in every situation, by prayer and petition, with thanksgiving, present your requests to God.", "Philippians 4:6", "NIV"),
      Quote("So whether you eat or drink or whatever you do, do it all for the glory of God.", "1 Corinthians 10:31", "NIV"),
      Quote("The name of the Lord is a fortified tower; the righteous run to it and are safe.", "Proverbs 18:10", "NIV"),
      Quote("Commit to the Lord whatever you do, and he will establish your plans.", "Proverbs 16:3", "NIV"),
      Quote("But the fruit of the Spirit is love, joy, peace, forbearance, kindness, goodness, faithfulness, gentleness and self-control.", "Galatians 5:22\u201323", "NIV"),
      Quote("Cast all your anxiety on him because he cares for you.", "1 Peter 5:7", "NIV"),
      Quote("Finally, brothers and sisters, whatever is true, whatever is noble, whatever is right, whatever is pure, whatever is lovely, whatever is admirable \u2014 if anything is excellent or praiseworthy \u2014 think about such things.", "Philippians 4:8", "NIV"),

      // ESV quotes
      Quote("The Lord is my light and my salvation; whom shall I fear?", "Psalm 27:1", "ESV"),
      Quote("For by grace you have been saved through faith. And this is not your own doing; it is the gift of God.", "Ephesians 2:8", "ESV"),
      Quote("He gives power to the faint, and to him who has no might he increases strength.", "Isaiah 40:29", "ESV"),
      Quote("Wait for the Lord; be strong, and let your heart take courage; wait for the Lord!", "Psalm 27:14", "ESV"),
      Quote("Delight yourself in the Lord, and he will give you the desires of your heart.", "Psalm 37:4", "ESV"),
      Quote("The steadfast love of the Lord never ceases; his mercies never come to an end; they are new every morning; great is your faithfulness.", "Lamentations 3:22\u201323", "ESV"),
      Quote("But they who wait for the Lord shall renew their strength; they shall mount up with wings like eagles; they shall run and not be weary; they shall walk and not faint.", "Isaiah 40:31", "ESV"),
      Quote("And let us not grow weary of doing good, for in due season we will reap, if we do not give up.", "Galatians 6:9", "ESV"),
      Quote("In all your ways acknowledge him, and he will make straight your paths.", "Proverbs 3:6", "ESV"),
      Quote("No temptation has overtaken you that is not common to man. God is faithful, and he will not let you be tempted beyond your ability.", "1 Corinthians 10:13", "ESV"),
      Quote("The Lord is near to the brokenhearted and saves the crushed in spirit.", "Psalm 34:18", "ESV"),
      Quote("If we confess our sins, he is faithful and just to forgive us our sins and to cleanse us from all unrighteousness.", "1 John 1:9", "ESV"),
      Quote("For the word of God is living and active, sharper than any two-edged sword.", "Hebrews 4:12", "ESV"),
      Quote("Count it all joy, my brothers, when you meet trials of various kinds, for you know that the testing of your faith produces steadfastness.", "James 1:2\u20133", "ESV"),
      Quote("Draw near to God, and he will draw near to you.", "James 4:8", "ESV"),

      // NKJV quotes
      Quote("I can do all things through Christ who strengthens me.", "Philippians 4:13", "NKJV"),
      Quote("The Lord is my shepherd; I shall not want.", "Psalm 23:1", "NKJV"),
      Quote("For God has not given us a spirit of fear, but of power and of love and of a sound mind.", "2 Timothy 1:7", "NKJV"),
      Quote("The Lord is my rock and my fortress and my deliverer; my God, my strength, in whom I will trust.", "Psalm 18:2", "NKJV"),
      Quote("Blessed is the man who walks not in the counsel of the ungodly, nor stands in the path of sinners, nor sits in the seat of the scornful.", "Psalm 1:1", "NKJV"),
      Quote("As iron sharpens iron, so a man sharpens the countenance of his friend.", "Proverbs 27:17", "NKJV"),
      Quote("The fear of the Lord is the beginning of wisdom, and the knowledge of the Holy One is understanding.", "Proverbs 9:10", "NKJV"),
      Quote("But those who wait on the Lord shall renew their strength; they shall mount up with wings like eagles.", "Isaiah 40:31", "NKJV"),
      Quote("And you shall know the truth, and the truth shall make you free.", "John 8:32", "NKJV"),
      Quote("He who dwells in the secret place of the Most High shall abide under the shadow of the Almighty.", "Psalm 91:1", "NKJV"),

      // KJV quotes
      Quote("The Lord is my strength and my shield; my heart trusted in him, and I am helped.", "Psalm 28:7", "KJV"),
      Quote("Thy word have I hid in mine heart, that I might not sin against thee.", "Psalm 119:11", "KJV"),
      Quote("The earth is the Lord\u2019s, and the fulness thereof; the world, and they that dwell therein.", "Psalm 24:1", "KJV"),
      Quote("A man\u2019s heart deviseth his way: but the Lord directeth his steps.", "Proverbs 16:9", "KJV"),
      Quote("The Lord is good, a strong hold in the day of trouble; and he knoweth them that trust in him.", "Nahum 1:7", "KJV"),
    )
  }
}
