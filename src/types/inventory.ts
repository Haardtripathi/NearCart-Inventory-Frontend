import type {
  Branch,
  Customer,
  DriverSummary,
  Nullable,
  OrderSource,
  PaymentStatus,
  PurchaseStatus,
  ReferenceType,
  SalesOrderStatus,
  StockMovementType,
  StockTransferStatus,
  Supplier,
} from './common'
import type { Product, ProductVariant } from './product'

export interface InventoryBalance {
  id: string
  branchId: string
  productId: string
  variantId: string
  onHand: string
  reserved: string
  incoming: string
  available: string
  updatedAt: string
  branch: Branch
  product: Product
  variant: ProductVariant
}

export interface InventoryLedgerEntry {
  id: string
  branchId: string
  productId: string
  variantId: string
  movementType: StockMovementType
  referenceType: ReferenceType
  referenceId?: Nullable<string>
  quantityDelta: string
  unitCost?: Nullable<string>
  beforeOnHand: string
  afterOnHand: string
  beforeReserved: string
  afterReserved: string
  note?: Nullable<string>
  createdAt: string
  branch: Branch
  product: Product
  variant: ProductVariant
  createdBy?: Nullable<{
    id: string
    fullName: string
    email: string
  }>
}

export interface StockAdjustmentPayload {
  branchId: string
  variantId: string
  quantity: string | number
  direction: 'IN' | 'OUT'
  note: string
  unitCost?: string | number
  batchNumber?: string
  expiryDate?: string
  manufactureDate?: string
}

export interface PurchaseItem {
  id?: string
  productId: string
  variantId: string
  quantity: string | number
  unitCost: string | number
  taxRate?: string | number
  discountAmount?: string | number
  batchNumber?: string | null
  expiryDate?: string | null
  metadata?: unknown
  product?: Product
  variant?: ProductVariant
  taxAmount?: string
  lineTotal?: string
}

export interface PurchaseReceipt {
  id: string
  branchId: string
  supplierId?: Nullable<string>
  receiptNumber: string
  status: PurchaseStatus
  invoiceDate?: Nullable<string>
  receivedAt?: Nullable<string>
  subtotal: string
  taxTotal: string
  discountTotal: string
  total: string
  notes?: Nullable<string>
  supplier?: Nullable<Supplier>
  branch: Branch
  items: PurchaseItem[]
  createdAt: string
  updatedAt: string
}

export interface PurchasePayload {
  branchId: string
  supplierId?: string | null
  receiptNumber?: string
  invoiceDate?: string | null
  receivedAt?: string | null
  notes?: string | null
  items: PurchaseItem[]
}

export interface SalesOrderItem {
  id?: string
  productId: string
  variantId: string
  quantity: string | number
  unitPrice?: string | number
  taxRate?: string | number
  discountAmount?: string | number
  metadata?: unknown
  product?: Product
  variant?: ProductVariant
  productNameSnapshot?: string
  variantNameSnapshot?: string
  skuSnapshot?: string
  taxAmount?: string
  lineTotal?: string
  /** Pieces the branch has left, on a new order. Null or absent: not counted, so never short. */
  stockLeft?: number | null
}

export interface PhotoItemLine {
  lineId: string
  note: string | null
  quantity: number
  photos: string[]
  unitPrice: number | null
  status: 'WAITING' | 'PRICED' | 'UNAVAILABLE' | 'ACCEPTED' | 'DECLINED'
}

export interface SalesOrder {
  /** Chat messages (customer and driver) the shop hasn't read. */
  unreadMessages?: number
  /** The customer is adding forgotten items right now: nothing can be accepted until they are done. */
  addingItems?: { until: string; secondsLeft: number } | null
  /** What the customer added after placing the order (already part of `items`). */
  addedItems?: Array<{ productId: string; name: string | null; quantity: number }> | null
  /** Items the customer added by photo; the shop prices them before confirming. */
  photoItems?: { state: 'AWAITING_SHOP' | 'AWAITING_CUSTOMER' | 'ANSWERED'; lines: PhotoItemLine[] } | null
  id: string
  branchId: string
  customerId?: Nullable<string>
  orderNumber: string
  source: OrderSource
  status: SalesOrderStatus
  paymentStatus: PaymentStatus
  subtotal: string
  taxTotal: string
  discountTotal: string
  total: string
  notes?: Nullable<string>
  rejectionReason?: Nullable<string>
  branch: Branch
  customer?: Nullable<Customer>
  items: SalesOrderItem[]
  /**
   * Driver assignment — set once status reaches READY via `POST /sales-orders/:id/assign-driver`.
   * The nested `assignedDriver` object shape follows the same "id + summary fields" convention as
   * `customer`/`branch` on this record; the backend contract in PHASE1_REQUIREMENTS.md only
   * documents the request/response for the driver endpoints themselves, not this embed, so this
   * is inferred from existing SalesOrder response conventions rather than a doc'd field.
   */
  assignedDriverId?: Nullable<string>
  assignedDriver?: Nullable<DriverSummary>
  driverReplacement?: { expectedDriverId: string; expectedAssignedAt: string; poolOnly?: boolean } | null
  /** When the assigned driver accepted the offer; null = no driver, or still waiting for a yes. */
  driverAcceptedAt?: Nullable<string>
  /** Reported by the driver on the road; read them through roadNote()/deliveredFacts(). */
  arrivedForDropAt?: Nullable<string>
  deliveryDelay?: unknown
  pickupProblem?: unknown
  lateAlertLevel?: Nullable<number>
  customerPaidBy?: Nullable<'CASH' | 'UPI'>
  deliveredDistanceM?: Nullable<number>
  /** What the customer chose at checkout. Null = nothing special. */
  wishes?: Nullable<{ ifMissing: 'ASK' | 'SEND_REST'; paysWith: number | null }>
  /** Earlier orders of the same customer here. In the list only on new orders. */
  customerHistory?: Nullable<CustomerHistory>
  /** Order page only: the customer asked not to get these drivers again. */
  unwantedDriverIds?: string[]
  /** "Order for later": the hour the customer chose. Null = as soon as possible. */
  deliverFrom?: Nullable<string>
  deliverUntil?: Nullable<string>
  /** When a driver is called for such an order. Null once that time has come. */
  driverCalledAt?: Nullable<string>
  arrivedForPickupAt?: Nullable<string>
  /** Photos the driver took when collecting and delivering. Deleted (null) after 90 days. */
  pickupPhotoUrl?: Nullable<string>
  pickupPhotoAt?: Nullable<string>
  /** Every photo of the step, the single ones included. Null = there is only the single one. */
  pickupPhotoUrls?: Nullable<string[]>
  pickupPackageProof?: Nullable<{ packageCount: number; packages: Array<{ number: number; photoIndexes: number[] }> }>
  deliveryProofPhotoUrls?: Nullable<string[]>
  deliveryProofPhotoUrl?: Nullable<string>
  deliveryProofPhotoAt?: Nullable<string>
  /**
   * Delivery batching (backend 279ea8f). Optional: an older backend sends none of them.
   *  - checkoutGroupId / combinedDelivery: the customer ordered from this shop AND another shop in
   *    one checkout, delivered in ONE NearCart driver trip — own-driver dispatch is refused.
   *  - deliverySpeed: SAVER = cheaper shared delivery (the driver may carry other customers' orders).
   *  - dispatchHold: a packed (READY) order deliberately held so it can be combined — NOT "no
   *    driver found". See features/sales-orders/delivery-batching.tsx.
   */
  checkoutGroupId?: Nullable<string>
  combinedDelivery?: Nullable<boolean>
  deliverySpeed?: Nullable<DeliverySpeed>
  deliveryTripId?: Nullable<string>
  dispatchHold?: Nullable<DispatchHold>
  /** NEARCART (default) or OWN_DRIVER — an own-driver order only accepts this branch's drivers. */
  driverDispatchMode?: Nullable<'NEARCART' | 'OWN_DRIVER'>
  /**
   * Shop-side "some items unavailable" proposal (Partner app). While AWAITING_CUSTOMER the backend
   * refuses Confirm; CUSTOMER_ACCEPTED means Confirm applies the reduced order.
   */
  partialFulfilment?: Nullable<PartialFulfilment>
  /** Found missing after accepting: the order is already smaller. Undefined on an older server, which can't do it. */
  takenOff?: Nullable<{
    items: Array<{ itemId: string; name: string; fromQuantity: number; toQuantity: number }>
    amountPayable: number | null
    customerMayCancel: boolean
  }>
  /** What the current driver pays the shop for the goods. Null or missing: nothing to do with it. */
  goodsPayment?: Nullable<GoodsPayment>
  createdAt: string
  updatedAt: string
}

export type DeliverySpeed = 'STANDARD' | 'SAVER'

/** The driver's payment for the goods (backend modules/goods-payments): the driver pays the shop,
 *  then keeps what the customer pays. `null` = no such payment, everything works as before. */
export interface GoodsPayment {
  paymentId: string | null
  /** NONE = nothing to pay at pickup (paid online, or the shop's own driver). */
  mode: 'AT_PICKUP' | 'AFTER_DELIVERY' | 'NONE'
  amount: number
  /** PAID = the driver says so, the shop has not answered yet. null with mode NONE. */
  status: 'DUE' | 'PAID' | 'RECEIVED' | 'NOT_RECEIVED' | null
  method: 'CASH' | 'UPI' | null
  paidAt: string | null
  answeredAt: string | null
  /** Several orders paid in one go: `amount` is the whole handover, one answer counts for all. */
  paidTogether: { amount: number; orders: number } | null
  refund: {
    status: 'DUE' | 'GIVEN' | 'RECEIVED' | 'DISPUTED'
    amount: number
    reason: 'NOT_DELIVERED' | 'CANCELLED' | 'DRIVER_CHANGED' | 'SHOP_DELIVERED' | null
  } | null
}

export type PartialFulfilmentState = 'AWAITING_CUSTOMER' | 'CUSTOMER_ACCEPTED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED'

/** A line the shop said it cannot supply at all. */
export interface PartialFulfilmentRemovedItem {
  itemId: string
  name: string
  variantName?: Nullable<string>
  quantity: number
  lineTotal: number
}

/** A line the shop can only supply part of. */
export interface PartialFulfilmentReducedItem {
  itemId: string
  name: string
  variantName?: Nullable<string>
  fromQuantity: number
  toQuantity: number
  lineTotal: number
}

/**
 * What the shop asked the customer to approve (POST /sales-orders/:id/propose-partial). Every
 * field but `state` is optional: an older backend may send less.
 */
export interface PartialFulfilment {
  state: PartialFulfilmentState
  proposedAt?: Nullable<string>
  respondedAt?: Nullable<string>
  expiresAt?: Nullable<string>
  note?: Nullable<string>
  removedItems?: Nullable<PartialFulfilmentRemovedItem[]>
  reducedItems?: Nullable<PartialFulfilmentReducedItem[]>
  originalTotal?: Nullable<number>
  proposedTotal?: Nullable<number>
  proposedAmountPayable?: Nullable<number>
  /** What the shop offers for a missing line. Not in the totals until the customer takes it. */
  replacements?: Nullable<PartialFulfilmentReplacement[]>
}

export interface PartialFulfilmentReplacement {
  itemId: string
  forName: string
  name: string
  size?: Nullable<string>
  quantity: number
  unitPrice: number
  lineTotal: number
  /** Null until the customer answers. */
  accepted: Nullable<boolean>
}

/** Something the shop can offer for an item it is short of (GET …/items/:itemId/replacements). */
export interface ReplacementChoice {
  productId: string
  variantId: string
  name: string
  size: Nullable<string>
  brand: Nullable<string>
  imageUrl: Nullable<string>
  unitPrice: number
  /** Null when the shop keeps no count of it. */
  stockLeft: Nullable<number>
}

export interface CustomerHistory {
  delivered: number
  /** Nobody took these at the door: refused, or not reachable. */
  notTaken: number
  /** Set = this shop takes no new orders from them. */
  blockedId: string | null
}

export interface DispatchHold {
  reason: 'WAITING_FOR_BASKET_SHOPS' | 'WAITING_FOR_SAVER_PARTNER'
  /** ISO timestamp — the latest moment the order is held before it goes out on its own. */
  releaseAt: string
}

export interface SalesOrderPayload {
  branchId: string
  customerId?: string | null
  orderNumber?: string
  source?: OrderSource
  status?: Extract<SalesOrderStatus, 'DRAFT' | 'PENDING' | 'READY' | 'OUT_FOR_DELIVERY'>
  paymentStatus?: PaymentStatus
  notes?: string | null
  /** A walk-in customer has the items already: the sale is finished at once. */
  handedOver?: boolean
  items: SalesOrderItem[]
}

export interface StockTransferItem {
  id?: string
  productId: string
  variantId: string
  quantity: string | number
  unitCost?: string | number
  product?: Product
  variant?: ProductVariant
}

export interface StockTransfer {
  id: string
  fromBranchId: string
  toBranchId: string
  transferNumber: string
  status: StockTransferStatus
  notes?: Nullable<string>
  fromBranch: Branch
  toBranch: Branch
  items: StockTransferItem[]
  createdAt: string
  updatedAt: string
}

export interface StockTransferPayload {
  fromBranchId: string
  toBranchId: string
  transferNumber?: string
  notes?: string | null
  items: StockTransferItem[]
}

// `type` is intentionally `string`, not a narrow union — the backend's NotificationLogType enum
// (currently LOW_STOCK/NEW_ORDER) is expected to grow (e.g. auto-assign-failed, driver-arrived)
// and the UI must render any unrecognized type gracefully rather than break/omit it.
export interface NotificationLog {
  id: string
  organizationId: string
  type: string
  title: string
  body: string
  data?: Nullable<Record<string, unknown>>
  readAt?: Nullable<string>
  createdAt: string
}

export interface DashboardSummaryCard {
  label: string
  value: number
  tone?: 'default' | 'warning' | 'success'
  deltaLabel?: string
}

export interface DashboardState {
  totalProducts: number
  lowStockItems: InventoryBalance[]
  // True low-stock count across the whole org/branch — `lowStockItems` above is fetched with
  // `limit: 5` purely to render the "Low stock preview" list, so its `.length` silently caps at 5
  // even when more items are actually low. See dashboard.api.ts.
  lowStockItemsTotal: number
  recentMovements: InventoryLedgerEntry[]
  recentOrders: SalesOrder[]
  importedMasterProducts: Product[]
}
