package io.dehub.playbilling

import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.ConsumeParams
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Google Play Billing for Riftn Token packs (one-time consumables).
 *
 * The app buys a pack, hands Play's signed purchase JSON to the server, and
 * consumes the purchase only after the server has credited it. A purchase
 * that was paid but never consumed (app closed, no network) is listed by
 * `unfinished` and finished on the next launch.
 */
class PlayBillingModule : Module() {
  private var client: BillingClient? = null
  private var connected = false
  private val details = mutableMapOf<String, ProductDetails>()
  private var pendingBuy: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("PlayBilling")
    Events("onTokenPurchase")

    AsyncFunction("prices") { ids: List<String>, promise: Promise ->
      withClient(promise) { billing ->
        val products = ids.map {
          QueryProductDetailsParams.Product.newBuilder()
            .setProductId(it)
            .setProductType(BillingClient.ProductType.INAPP)
            .build()
        }
        if (products.isEmpty()) {
          promise.resolve(emptyMap<String, String>())
          return@withClient
        }
        val params = QueryProductDetailsParams.newBuilder().setProductList(products).build()
        billing.queryProductDetailsAsync(params) { result, list ->
          if (result.responseCode != BillingClient.BillingResponseCode.OK) {
            promise.resolve(emptyMap<String, String>())
            return@queryProductDetailsAsync
          }
          val prices = mutableMapOf<String, String>()
          for (item in list.productDetailsList) {
            details[item.productId] = item
            item.oneTimePurchaseOfferDetails?.formattedPrice?.let { prices[item.productId] = it }
          }
          promise.resolve(prices)
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("buy") { productId: String, accountId: String, promise: Promise ->
      withClient(promise) { billing ->
        val product = details[productId]
        val activity = appContext.currentActivity
        if (product == null || activity == null || pendingBuy != null) {
          promise.resolve(mapOf("status" to "error"))
          return@withClient
        }
        val params = BillingFlowParams.newBuilder()
          .setProductDetailsParamsList(
            listOf(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(product).build()),
          )
          .setObfuscatedAccountId(accountId)
          .build()
        pendingBuy = promise
        val launched = billing.launchBillingFlow(activity, params)
        if (launched.responseCode != BillingClient.BillingResponseCode.OK) {
          pendingBuy = null
          promise.resolve(mapOf("status" to status(launched.responseCode)))
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("unfinished") { promise: Promise ->
      withClient(promise) { billing ->
        val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build()
        billing.queryPurchasesAsync(params) { result, purchases ->
          if (result.responseCode != BillingClient.BillingResponseCode.OK) {
            promise.resolve(emptyList<Map<String, String>>())
            return@queryPurchasesAsync
          }
          promise.resolve(purchases.filter { it.purchaseState == Purchase.PurchaseState.PURCHASED }.map { describe(it) })
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("consume") { purchaseToken: String, promise: Promise ->
      withClient(promise) { billing ->
        val params = ConsumeParams.newBuilder().setPurchaseToken(purchaseToken).build()
        billing.consumeAsync(params) { result, _ ->
          promise.resolve(result.responseCode == BillingClient.BillingResponseCode.OK)
        }
      }
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      try {
        client?.endConnection()
      } catch (e: Exception) {
        /* already gone */
      }
      client = null
      connected = false
    }
  }

  private fun describe(purchase: Purchase): Map<String, String> = mapOf(
    "productId" to (purchase.products.firstOrNull() ?: ""),
    "purchaseToken" to purchase.purchaseToken,
    "originalJson" to purchase.originalJson,
    "signature" to purchase.signature,
    "state" to if (purchase.purchaseState == Purchase.PurchaseState.PURCHASED) "purchased" else "pending",
  )

  private fun status(code: Int): String = when (code) {
    BillingClient.BillingResponseCode.USER_CANCELED -> "cancelled"
    BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED -> "owned"
    BillingClient.BillingResponseCode.BILLING_UNAVAILABLE,
    BillingClient.BillingResponseCode.FEATURE_NOT_SUPPORTED,
    BillingClient.BillingResponseCode.ITEM_UNAVAILABLE -> "unavailable"
    else -> "error"
  }

  private fun onPurchases(result: BillingResult, purchases: List<Purchase>?) {
    val waiting = pendingBuy
    pendingBuy = null
    val bought = purchases.orEmpty()
    if (result.responseCode == BillingClient.BillingResponseCode.OK && bought.isNotEmpty()) {
      val first = bought.first()
      val payload = describe(first)
      if (waiting != null) {
        waiting.resolve(payload + ("status" to payload["state"]!!))
      } else {
        sendEvent("onTokenPurchase", payload)
      }
      for (other in bought.drop(1)) sendEvent("onTokenPurchase", describe(other))
      return
    }
    waiting?.resolve(mapOf("status" to status(result.responseCode)))
  }

  private fun withClient(promise: Promise, block: (BillingClient) -> Unit) {
    val existing = client
    if (existing != null && connected && existing.isReady) {
      block(existing)
      return
    }
    val context = appContext.reactContext
    if (context == null) {
      promise.resolve(null)
      return
    }
    try {
      existing?.endConnection()
    } catch (e: Exception) {
      /* replaced below */
    }
    val billing = BillingClient.newBuilder(context.applicationContext)
      .setListener { result, purchases -> onPurchases(result, purchases) }
      .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
      .build()
    client = billing
    connected = false
    var settled = false
    billing.startConnection(object : BillingClientStateListener {
      override fun onBillingSetupFinished(result: BillingResult) {
        if (settled) return
        settled = true
        if (result.responseCode == BillingClient.BillingResponseCode.OK) {
          connected = true
          block(billing)
        } else {
          promise.resolve(null)
        }
      }

      override fun onBillingServiceDisconnected() {
        connected = false
        if (!settled) {
          settled = true
          promise.resolve(null)
        }
      }
    })
  }
}
