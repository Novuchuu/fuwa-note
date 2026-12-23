package app.fuwanote

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import app.fuwa.core.BackgroundSync

class BootSync : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != Intent.ACTION_BOOT_COMPLETED) return
    if (BackgroundSync.enabled(context)) BackgroundSync.schedule(context)
  }
}