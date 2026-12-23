"use client";

import { FormEvent, useState } from "react";
import { PackageCheck, SearchCheck, LoaderCircle } from "lucide-react";

type TrackedOrder = {
  orderNumber: string;
  status: string;
  fulfillmentType: string;
  scheduledFor: string | null;
  totalPaise: number;
  items: {
    productName: string;
    variantName: string | null;
    quantity: number;
    unit: string;
  }[];
};

const statusLabels: Record<string, string> = {
  PENDING: "Order received",
  CONFIRMED: "Order confirmed",
  PREPARING: "Being prepared",
  READY_FOR_PICKUP: "Ready for pickup",
  OUT_FOR_DELIVERY: "Out for delivery",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

const pickupSteps = [
  "PENDING",
  "CONFIRMED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "COMPLETED",
];

const deliverySteps = [
  "PENDING",
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "COMPLETED",
];

function formatPrice(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export default function TrackOrderPage() {
  const [orderNumber, setOrderNumber] = useState("");
  const [email, setEmail] = useState("");
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setOrder(null);
    setLoading(true);

    try {
      const response = await fetch("/api/track-order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          orderNumber: orderNumber.trim(),
          email: email.trim().toLowerCase(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Unable to find your order.");
        return;
      }

      setOrder(data.order);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const isDelivery = order?.fulfillmentType === "DELIVERY";

  const steps = isDelivery ? deliverySteps : pickupSteps;

  const activeStep = order ? steps.indexOf(order.status) : -1;

  const isCancelled = order?.status === "CANCELLED";

  return (
    <section className="checkout-section">
      <div className="container">
        <div className="order-confirmation">
          <div className="order-confirmation-icon">
            <PackageCheck size={34} />
          </div>

          <div className="eyebrow">Order support</div>
          <h1 className="section-heading">Track your order</h1>
          <p>
            Enter your order number and checkout email address to view the
            latest status of your bakery order.
          </p>

          <form onSubmit={handleSubmit} className="order-tracking-form">
            <label htmlFor="tracking-order-number">Order number</label>
            <input
              id="tracking-order-number"
              type="text"
              value={orderNumber}
              onChange={(event) => setOrderNumber(event.target.value)}
              placeholder="Enter your order number"
              maxLength={100}
              required
            />

            <label htmlFor="tracking-email">Email address</label>
            <input
              id="tracking-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Email used during checkout"
              maxLength={254}
              autoComplete="email"
              required
            />

            {error && (
              <p role="alert" className="checkout-error">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="button button-primary"
              disabled={loading}
            >
              {loading ? (
                <>
                  <LoaderCircle size={18} />
                  Searching...
                </>
              ) : (
                <>
                  <SearchCheck size={18} />
                  Find my order
                </>
              )}
            </button>
          </form>

          {order && (
            <div className="tracking-result">
              <div className="eyebrow">Order details</div>
              <h2>{order.orderNumber}</h2>
              <p>
                Current status:{" "}
                <strong>{statusLabels[order.status] || order.status}</strong>
              </p>

              {isCancelled ? (
                <p className="tracking-cancelled">
                  This order has been cancelled.
                </p>
              ) : (
                <ol className="tracking-timeline">
                  {steps.map((step, index) => (
                    <li
                      key={step}
                      className={index <= activeStep ? "is-active" : ""}
                      aria-current={index === activeStep ? "step" : undefined}
                    >
                      <span className="tracking-timeline-dot" />
                      <span>{statusLabels[step]}</span>
                      {index === activeStep && (
                        <span className="tracking-current-label">Current</span>
                      )}
                    </li>
                  ))}
                </ol>
              )}

              {order.scheduledFor && (
                <p>
                  Scheduled for:{" "}
                  <strong>
                    {new Date(order.scheduledFor).toLocaleString("en-IN")}
                  </strong>
                </p>
              )}

              <p>
                Fulfillment:{" "}
                <strong>{isDelivery ? "Delivery" : "Pickup"}</strong>
              </p>

              <h3>Items ordered</h3>
              <ul>
                {order.items.map((item, index) => (
                  <li key={`${item.productName}-${index}`}>
                    {item.productName}
                    {item.variantName ? ` — ${item.variantName}` : ""}
                    {" × "}
                    {item.quantity} {item.unit}
                  </li>
                ))}
              </ul>

              <div className="order-number">
                <span>Order total</span>
                <strong>{formatPrice(order.totalPaise)}</strong>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
