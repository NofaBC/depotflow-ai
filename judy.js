"use strict";

/*
 * Judy for DepotFlow AI — guided prototype assistant
 *
 * Uses current browser records and deterministic topic matching.
 * No live AI, voice, Slack delivery, or external API calls.
 *
 * Load AFTER app.js.
 * Role filtering demonstrates behavior, not production security.
 */

(() => {
  if (document.getElementById("judyPanel")) return;

  const host = document.createElement("div");

  host.innerHTML = `
    <button
      id="judyLaunch"
      type="button"
      aria-controls="judyPanel"
      aria-expanded="false"
    >
      <span class="judyAvatar" aria-hidden="true">J</span>
      Ask Judy
    </button>

    <section
      id="judyPanel"
      hidden
      aria-label="Judy assistant"
    >
      <div class="judyHead">
        <span class="judyAvatar" aria-hidden="true">J</span>

        <div>
          <b>Judy</b>
          <small>Your DepotFlow assistant</small>
        </div>

        <button
          id="judyClose"
          type="button"
          aria-label="Close Judy"
        >×</button>
      </div>

      <div class="judyDisclaimer">
        Guided demo · Uses your local records · No live AI
      </div>

      <div
        id="judyMessages"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
      ></div>

      <div id="judySuggestions">
        <button type="button" data-question="My pickup status">
          Pickup status
        </button>
        <button type="button" data-question="Inventory">
          Inventory
        </button>
        <button type="button" data-question="Place an order">
          Place an order
        </button>
        <button type="button" data-question="Weekly summary">
          Weekly summary
        </button>
      </div>

      <form id="judyForm">
        <label class="srOnly" for="judyInput">
          Message Judy
        </label>

        <input
          id="judyInput"
          placeholder="Ask about orders, stock or pickups…"
          autocomplete="off"
          maxlength="500"
          required
        >

        <button type="submit">Send</button>
      </form>
    </section>
  `;

  document.body.append(host);

  const panel = document.getElementById("judyPanel");
  const launcher = document.getElementById("judyLaunch");
  const messages = document.getElementById("judyMessages");
  const input = document.getElementById("judyInput");

  let lastContext = "";

  function currentRole() {
    return document.getElementById("role")?.value ||
      "Warehouse / Dispatch";
  }

  function isDriver() {
    return currentRole() === "Driver";
  }

  function currentDriverId() {
    const selector = document.getElementById("driverSelect");
    const value = selector?.value || selectedDriver;

    return value ? Number(value) : null;
  }

  function contextKey() {
    return `${currentRole()}:${isDriver() ? currentDriverId() : "all"}`;
  }

  function scopedOrders() {
    if (!isDriver()) return [...db.orders];

    const driverId = currentDriverId();

    return db.orders.filter(
      (order) => order.driver === driverId
    );
  }

  function sortedOrders(orders) {
    return [...orders].sort((a, b) =>
      `${a.date}T${time(a.minute)}`
        .localeCompare(`${b.date}T${time(b.minute)}`)
    );
  }

  function addMessage(text, user = false, actions = []) {
    const message = document.createElement("div");

    message.className =
      "judyMessage" + (user ? " judyUser" : "");

    const content = document.createElement("div");
    content.textContent = text;
    message.append(content);

    actions.forEach((action) => {
      const button = document.createElement("button");

      button.type = "button";
      button.textContent = action.label;

      button.addEventListener("click", () => {
        /*
         * Recheck context before running a previously displayed
         * action. Do not retain actions from another demo role.
         */
        if (contextKey() !== action.context) {
          refreshContext();

          addMessage(
            "The selected view changed. Please ask again " +
            "so I can use the current profile."
          );

          return;
        }

        action.run();
      });

      message.append(button);
    });

    messages.append(message);
    messages.scrollTop = messages.scrollHeight;
  }

  function action(label, run) {
    return {
      label,
      run,
      context: contextKey()
    };
  }

  function welcome() {
    const driver = isDriver() ? d(currentDriverId()) : null;

    if (isDriver()) {
      addMessage(
        `Hi${driver ? ", " + driver.name : ""}! I’m Judy. ` +
        "I can help you prepare an order, check your pickup, " +
        "find your assigned door, or review your completed BOLs.\n\n" +
        "This is a guided demonstration using your selected " +
        "distributor’s local records."
      );

      return;
    }

    addMessage(
      "Hi, I’m Judy. I can check pickup status, inventory, " +
      "picking priorities, and weekly totals—or guide you " +
      "to an order or disruption review form.\n\n" +
      "Try “Is DF-1001 ready?” or “What needs picking next?”"
    );
  }

  function refreshContext() {
    const next = contextKey();

    if (next === lastContext) return;

    lastContext = next;
    messages.replaceChildren();
    welcome();
  }

  function toggleJudy(force) {
    const open = typeof force === "boolean"
      ? force
      : panel.hidden;

    panel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));

    if (open) {
      refreshContext();
      input.focus();
    } else {
      launcher.focus();
    }
  }

  function closeForAction() {
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
  }

  function openPage(destination) {
    closeForAction();
    go(destination);
  }

  function orderAction() {
    return action("Review order form", () => {
      closeForAction();
      newOrder();
    });
  }

  function getReferences(question) {
    const route = question.match(/\broute\s*#?\s*(\d+)\b/i);
    const order = question.match(/\bdf-\d+\b/i);

    return {
      route: route ? route[1] : null,
      orderId: order ? order[0].toUpperCase() : null
    };
  }

  function matchingOrders(question) {
    const references = getReferences(question);
    let orders = scopedOrders();

    if (references.route) {
      orders = orders.filter(
        (order) => String(order.snapRoute) === references.route
      );
    }

    if (references.orderId) {
      orders = orders.filter(
        (order) => order.id === references.orderId
      );
    }

    return {
      orders: sortedOrders(orders),
      explicit: Boolean(references.route || references.orderId)
    };
  }

  function statusText(order) {
    let readiness;

    if (order.status === "Ready") {
      readiness = "Warehouse staff confirmed readiness.";
    } else if (order.status === "Collected") {
      readiness = "Pickup completed.";
    } else if (order.status === "No-show") {
      readiness = "Recorded as a no-show.";
    } else if (order.status === "Cancelled") {
      readiness = "Order cancelled.";
    } else {
      readiness = "Not yet confirmed ready by warehouse staff.";
    }

    return (
      `${order.id} · ${order.snapName} · Route ${order.snapRoute}\n` +
      `${order.date} at ${time(order.minute)} · ${order.status}\n` +
      `${picked(order)} of ${total(order)} cases recorded as picked.\n` +
      `Door / gate: ${order.door || "not assigned"}.\n` +
      readiness +
      (order.bol ? `\nBOL: ${order.bol.id}` : "")
    );
  }

  function pickupAnswer(orders) {
    if (!orders.length) {
      return {
        text: "No pickup orders are available in this selected view."
      };
    }

    const visible = orders.slice(0, 6);

    return {
      text:
        visible.map(statusText).join("\n\n") +
        (orders.length > visible.length
          ? `\n\n${orders.length - visible.length} additional orders ` +
            "are available in the dashboard."
          : "")
    };
  }

  function inventoryAnswer() {
    if (isDriver()) {
      return {
        text:
          "The order form shows available products and case " +
          "quantities. I can help you prepare an order for your " +
          "selected route.\n\nWarehouse-wide inventory reporting " +
          "is in the warehouse and market-manager demo views.",
        actions: [orderAction()]
      };
    }

    return {
      text:
        db.products.map((item) => {
          const allocated = reserved(item.id);
          const available = item.stock - allocated;

          return (
            `${item.id} · ${item.name}\n` +
            `${available} available · ${allocated} reserved · ` +
            `${item.stock} on hand\n` +
            `${item.pieces} pieces per case · ${item.location}`
          );
        }).join("\n\n") +
        "\n\nOn-hand inventory includes staged cases. " +
        "These are recorded counts, not a fresh physical recount.",
      actions: [
        action("Open inventory", () => {
          openPage("Receiving & inventory");
        })
      ]
    };
  }

  function weekRange(question) {
    /*
     * With no supplied date, use the fixed prototype week.
     * Accept an explicit YYYY-MM-DD date to select another week.
     */
    const match = question.match(/\b\d{4}-\d{2}-\d{2}\b/);
    const dateString = match ? match[0] : DEMO_DATE;

    if (!validDate(dateString)) return null;

    const date = new Date(`${dateString}T12:00:00Z`);
    const day = date.getUTCDay();

    date.setUTCDate(
      date.getUTCDate() - (day === 0 ? 6 : day - 1)
    );

    const start = date.toISOString().slice(0, 10);

    date.setUTCDate(date.getUTCDate() + 6);

    return {
      start,
      end: date.toISOString().slice(0, 10)
    };
  }

  function weeklyAnswer(question, orders) {
    const range = weekRange(question);

    if (!range) {
      return {
        text:
          "Please use a valid date in YYYY-MM-DD format, " +
          "such as “Weekly summary 2026-12-01”."
      };
    }

    const completed = orders.filter(
      (order) =>
        order.bol &&
        order.date >= range.start &&
        order.date <= range.end
    );

    let cases = 0;
    let pieces = 0;

    completed.forEach((order) => {
      order.bol.lines.forEach((line) => {
        cases += line.picked;
        pieces += line.picked * line.pieces;
      });
    });

    const details = completed.length
      ? completed.map((order) =>
          `${order.id} · Route ${order.snapRoute} · ${order.bol.id}`
        ).join("\n")
      : "No finalized BOLs in this period.";

    const actions = isDriver()
      ? []
      : [
          action("Open weekly reports", () => {
            openPage("Weekly reports");

            document.getElementById("week").value = range.start;

            const references = getReferences(question);

            if (references.route) {
              const driver = db.drivers.find(
                (entry) => String(entry.route) === references.route
              );

              if (driver) {
                document.getElementById("reportdriver").value =
                  String(driver.id);
              }
            }

            report();
          })
        ];

    return {
      text:
        `Week: ${range.start} through ${range.end}.\n` +
        `${completed.length} completed pickups · ` +
        `${cases} cases · ${pieces} pieces.\n\n` +
        details +
        "\n\nTotals use actual released quantities and the " +
        "pieces-per-case values saved on each finalized BOL.",
      actions
    };
  }

  function pickingAnswer(orders) {
    if (isDriver()) {
      return pickupAnswer(orders);
    }

    const next = sortedOrders(
      orders.filter(
        (order) => active(order) && order.status !== "Ready"
      )
    )[0];

    if (!next) {
      return {
        text: "No active orders currently need preparation."
      };
    }

    const remaining = next.lines
      .filter((line) => line.qty > line.picked)
      .map((line) =>
        `${line.item} · ${p(line.item).name}: ` +
        `${line.qty - line.picked} cases remaining`
      );

    return {
      text:
        `Next preparation: ${next.id}.\n` +
        `${next.snapName} · Route ${next.snapRoute}\n` +
        `${next.date} at ${time(next.minute)}.\n\n` +
        (remaining.length
          ? remaining.join("\n")
          : "All cases are scanned; staff readiness confirmation remains.") +
        "\n\nI do not mark an order ready automatically.",
      actions: [
        action("Open picking record", () => {
          const current = db.orders.find(
            (order) => order.id === next.id
          );

          if (!current || !active(current)) {
            addMessage("That order is no longer active. Ask for the next order.");
            return;
          }

          closeForAction();
          openOrder(current.id);
        })
      ]
    };
  }

  function bolAnswer(orders) {
    const completed = orders.filter((order) => order.bol);

    if (!completed.length) {
      return {
        text:
          "There is no finalized BOL for the matching orders. " +
          "Warehouse staff must verify the cases, record any " +
          "discrepancy, obtain required signatures, and complete release."
      };
    }

    return {
      text:
        completed.map((order) =>
          `${order.bol.id} · ${order.snapName} · ` +
          `Route ${order.snapRoute} · ${order.date}`
        ).join("\n") +
        "\n\nOpen a BOL to print it or save it as a PDF.",
      actions: completed.slice(0, 3).map((order) =>
        action(`Open ${order.bol.id}`, () => {
          const allowed = scopedOrders().some(
            (entry) => entry.id === order.id && entry.bol
          );

          if (!allowed) {
            addMessage("That BOL is no longer available in this view.");
            return;
          }

          closeForAction();
          showBOL(order.id);
        })
      )
    };
  }

  function arrivalAnswer(orders) {
    const upcoming = orders.filter(active);

    if (!isDriver()) {
      return {
        text:
          "Drivers use “I’m here” on their pickup card. " +
          "The prototype records arrival and creates a Slack " +
          "preview for dispatch. Dispatch assigns the door or gate.",
        actions: [
          action("Open pickup schedule", () => {
            openPage("Pickup schedule");
          })
        ]
      };
    }

    if (!upcoming.length) {
      return {
        text: "There are no active pickups to check in for."
      };
    }

    const next = upcoming[0];

    return {
      text:
        `${next.id} · ${next.date} at ${time(next.minute)}.\n` +
        (next.arrived
          ? "Your arrival is already recorded."
          : "If you are physically at the facility, confirm your arrival below.") +
        `\nDoor / gate: ${next.door || "awaiting assignment"}.`,
      actions: next.arrived
        ? []
        : [
            action(`Confirm arrival for ${next.id}`, () => {
              const allowed = scopedOrders().find(
                (order) => order.id === next.id && active(order)
              );

              if (!allowed) {
                addMessage("This pickup is no longer active.");
                return;
              }

              closeForAction();
              checkin(allowed.id);
            })
          ]
    };
  }

  function answer(question) {
    const q = question.trim().toLowerCase();
    const result = matchingOrders(question);
    const orders = result.orders;

    if (result.explicit && !orders.length) {
      return {
        text:
          "No matching order is available in this selected demo view. " +
          "Check the route or order number."
      };
    }

    if (/^(hi|hello|hey|good morning|good afternoon)[!.\s]*$/.test(q)) {
      return {
        text:
          "Hello! I can help with orders, pickup status, inventory, " +
          "BOLs, weekly summaries, and scheduling questions. " +
          "Choose a suggested task below."
      };
    }

    if (/\b(thanks|thank you)\b/.test(q)) {
      return {
        text: "You’re welcome! I’m here when you need another order or pickup check."
      };
    }

    if (
      /\b(place|create|submit)\b.*\border\b/.test(q) ||
      /\bnew order\b/.test(q) ||
      /\border\s+\d+\s+cases?\b/.test(q)
    ) {
      return {
        text:
          "Let’s prepare your order. The form lets you choose " +
          "products, enter case quantities, and request a pickup.\n\n" +
          "It checks stock, two-weekday notice, and 20-minute " +
          "appointments. You review the proposed time before " +
          "confirming. I have not submitted anything or " +
          "automatically filled quantities from your message.",
        actions: [orderAction()]
      };
    }

    if (/\b(login|permission|access|password|security)\b/.test(q)) {
      return {
        text:
          "This prototype uses a demo role selector, not real user logins. " +
          "Production is planned to use individual accounts with " +
          "server-enforced role and company permissions.\n\n" +
          "Judy must follow those same permissions. Do not enter " +
          "passwords or API keys into this demonstration."
      };
    }

    if (/\b(slack|notifications?|alerts?)\b/.test(q)) {
      return {
        text:
          "Slack is planned for order confirmations, readiness, " +
          "driver arrivals, delays, and assigned doors.\n\n" +
          "Here, notifications are previews only. No external " +
          "message is sent. Live delivery requires connected " +
          "accounts and verified private destinations.",
        actions: isDriver()
          ? []
          : [
              action("Open alert previews", () => {
                openPage("Alerts & exceptions");
              })
            ]
      };
    }

    if (/\b(delay|disruption|equipment|breakdown)\b/.test(q)) {
      if (isDriver()) {
        return {
          text:
            "The appointment shown in your pickup record is the " +
            "current demo schedule. If dispatch changes it, the " +
            "prototype creates a notification preview.\n\n" +
            "No live Slack alert is sent. Ask “My pickup status” " +
            "to see your recorded appointment."
        };
      }

      return {
        text:
          "I can open the disruption form. Enter the affected " +
          "date, starting time, delay, and reason.\n\n" +
          "You approve the change before appointments move. " +
          "The prototype blocks changes extending beyond closing " +
          "and creates Slack previews for affected drivers.",
        actions: [
          action("Review disruption", () => {
            closeForAction();
            disruption();
          })
        ]
      };
    }

    if (/\b(forecast|weather|predict|season|replenish)\b/.test(q)) {
      return {
        text:
          "Demand planning currently uses fictional weekly " +
          "baselines with adjustable season and weather factors. " +
          "It has no live weather feed or trained forecasting model.\n\n" +
          "Production recommendations should consider sales, " +
          "returns, shortages, lead times, and shelf life. " +
          "A manager should approve replenishment decisions.",
        actions: isDriver()
          ? []
          : [
              action("Open demand planning", () => {
                openPage("Demand planning");
              })
            ]
      };
    }

    if (/\b(no[- ]?show|fees?|charges?|penalt)/.test(q)) {
      return {
        text:
          "Missed pickups can be recorded for supervisor review. " +
          "A proposed fee is only a record; the prototype does " +
          "not collect money or charge a driver.\n\n" +
          "Production needs an agreed policy covering cancellation " +
          "deadlines, exceptions, waivers, and the responsible billing party.",
        actions: isDriver()
          ? []
          : [
              action("Open exception reviews", () => {
                openPage("Alerts & exceptions");
              })
            ]
      };
    }

    if (/\b(scan|barcode|scanner|bluetooth)\b/.test(q)) {
      return {
        text:
          "Receiving scans add one case to stock. Picking scans " +
          "add one case to the selected order’s staged quantity. " +
          "Wrong products and over-picking are blocked.\n\n" +
          "Use a keyboard-mode Bluetooth/USB scanner or type " +
          "sample barcodes 101001–101004. Camera scanning is not " +
          "implemented. A product barcode identifies the product, " +
          "not necessarily a unique physical case."
      };
    }

    if (/\b(api|integration|connect|sync)\b/.test(q)) {
      return {
        text:
          "DepotFlow is designed as a standalone application " +
          "with future APIs for products, routes, incoming orders, " +
          "inventory, and completed pickups.\n\n" +
          "The current prototype only shows sample payloads. " +
          "It does not connect to a warehouse system or upload data.",
        actions: isDriver()
          ? []
          : [
              action("View connection previews", () => {
                openPage("Connections");
              })
            ]
      };
    }

    if (/\b(inventory|stock|shortages?)\b/.test(q)) {
      return inventoryAnswer();
    }

    if (
      /\b(weekly|summary|report|collected|pieces)\b/.test(q)
    ) {
      return weeklyAnswer(question, orders);
    }

    if (/\b(bol|bill of lading|document|settlement)\b/.test(q)) {
      return bolAnswer(orders);
    }

    if (
      /\b(arrived|arrival|check[- ]?in)\b/.test(q) ||
      /\bi[’']?m here\b/.test(q)
    ) {
      return arrivalAnswer(orders);
    }

    if (
      /\b(picking|prepare next)\b/.test(q) ||
      /\bwhat.*pick.*next\b/.test(q)
    ) {
      return pickingAnswer(orders);
    }

    if (
      /\b(hours|deadline|notice|48 hours|two weekdays|rules)\b/.test(q)
    ) {
      return {
        text:
          "Demo facility hours: Monday–Friday, 04:00–15:00 " +
          "Maryland local time.\n\n" +
          "One driver is served every 20 minutes, including " +
          "case verification, loading, and BOL signing. " +
          "The last slot begins at 14:40.\n\n" +
          "Submit two weekdays in advance at the same clock time. " +
          "Monday 07:00 requires Thursday 07:00 submission; " +
          "Tuesday 07:00 requires Friday 07:00 submission.\n\n" +
          "Earlier submissions receive priority. Holidays and " +
          "staff breaks are not configured in this demo."
      };
    }

    if (
      /\b(pickup|status|ready|door|gate|order|appointment)\b/.test(q) ||
      result.explicit
    ) {
      return pickupAnswer(orders);
    }

    return {
      text:
        "This guided demo understands pickup status, order IDs " +
        "(such as DF-1001), route numbers, inventory, weekly " +
        "summaries, BOLs, order creation, delays, and forecasting.\n\n" +
        "Try “Route 878 pickup status” or “Weekly summary 2026-12-01”. " +
        "I cannot answer unrelated questions or perform arbitrary actions."
    };
  }

  function askJudy(question) {
    const text = String(question || "").trim().slice(0, 500);
    if (!text) return;

    toggleJudy(true);
    refreshContext();
    addMessage(text, true);

    try {
      const response = answer(text);

      addMessage(
        response.text,
        false,
        response.actions || []
      );
    } catch (error) {
      console.error("Judy demo error:", error);

      addMessage(
        "I couldn’t read that information from the current " +
        "demo records. Please check the dashboard or refresh the page."
      );
    }
  }

  launcher.addEventListener("click", () => toggleJudy());

  document.getElementById("judyClose").addEventListener(
    "click",
    () => toggleJudy(false)
  );

  document.getElementById("judyForm").addEventListener(
    "submit",
    (event) => {
      event.preventDefault();

      const question = input.value.trim();
      if (!question) return;

      input.value = "";
      askJudy(question);
    }
  );

  document.getElementById("judySuggestions").addEventListener(
    "click",
    (event) => {
      const button = event.target.closest("[data-question]");
      if (button) askJudy(button.dataset.question);
    }
  );

  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      toggleJudy(false);
    }
  });

  document.addEventListener("change", (event) => {
    if (
      event.target.id === "role" ||
      event.target.id === "driverSelect"
    ) {
      refreshContext();
    }
  });
})();
