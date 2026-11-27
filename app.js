"use strict";

/*
 * DepotFlow AI — NOFA interactive prototype
 *
 * Local browser storage only.
 * Slack, signatures, forecasting, and integrations are demonstrations.
 * Role selection is not authentication or production access control.
 */

const $ = (selector) => document.querySelector(selector);

const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      })[character]
  );

const STORAGE_KEY = "depotflow-v1";
const DEMO_DATE = "2026-12-01";
const DEMO_SUBMITTED = "2026-11-27T06:00";
const OPEN_MINUTE = 240; // 04:00
const LAST_SLOT = 880;   // 14:40
const SLOT_LENGTH = 20;

function seed() {
  return {
    products: [
      {
        id: "BA101",
        name: "Butter croissants",
        barcode: "101001",
        pieces: 12,
        stock: 180,
        location: "F-01"
      },
      {
        id: "BA102",
        name: "Blueberry muffins",
        barcode: "101002",
        pieces: 24,
        stock: 96,
        location: "F-02"
      },
      {
        id: "BA103",
        name: "Chocolate pastries",
        barcode: "101003",
        pieces: 12,
        stock: 24,
        location: "F-03"
      },
      {
        id: "BA104",
        name: "Cinnamon rolls",
        barcode: "101004",
        pieces: 18,
        stock: 120,
        location: "F-04"
      }
    ],

    drivers: [
      {
        id: 1,
        name: "Alex Morgan",
        route: "878",
        active: true,
        email: "alex@example.com"
      },
      {
        id: 2,
        name: "Jordan Lee",
        route: "215",
        active: true,
        email: "jordan@example.com"
      },
      {
        id: 3,
        name: "Sam Rivera",
        route: "342",
        active: true,
        email: "sam@example.com"
      }
    ],

    orders: [
      {
        id: "DF-1001",
        driver: 1,
        date: DEMO_DATE,
        minute: 420,
        requested: 420,
        status: "Ready",
        door: "2",
        arrived: false,
        lines: [
          { item: "BA101", qty: 12, picked: 12 },
          { item: "BA102", qty: 8, picked: 8 }
        ],
        submitted: "2026-11-26T06:30",
        snapRoute: "878",
        snapName: "Alex Morgan"
      },
      {
        id: "DF-1002",
        driver: 2,
        date: DEMO_DATE,
        minute: 440,
        requested: 420,
        status: "Picking",
        door: "",
        arrived: false,
        lines: [
          { item: "BA101", qty: 10, picked: 4 },
          { item: "BA103", qty: 6, picked: 0 }
        ],
        submitted: "2026-11-26T06:45",
        snapRoute: "215",
        snapName: "Jordan Lee"
      },
      {
        id: "DF-1003",
        driver: 3,
        date: DEMO_DATE,
        minute: 460,
        requested: 460,
        status: "Received",
        door: "",
        arrived: false,
        lines: [
          { item: "BA104", qty: 10, picked: 0 }
        ],
        submitted: "2026-11-26T07:00",
        snapRoute: "342",
        snapName: "Sam Rivera"
      }
    ],

    alerts: [
      {
        text:
          "DF-1001 is ready. Alex Morgan • Route 878 • " +
          "December 1 at 07:00, Door 2.",
        ack: false,
        driver: 1
      }
    ],

    audit: [],
    fees: []
  };
}

let db;

try {
  const stored = localStorage.getItem(STORAGE_KEY);
  db = stored ? JSON.parse(stored) : seed();

  if (
    !db ||
    !["products", "drivers", "orders", "alerts", "audit", "fees"]
      .every((key) => Array.isArray(db[key]))
  ) {
    db = seed();
  }
} catch {
  db = seed();
}

let page = "Overview";
let selected = "DF-1002";
let selectedDriver = db.drivers[0]?.id ?? null;
let pendingOrder = null;
let toastTimer;

const pages = [
  "Overview",
  "Orders & picking",
  "Receiving & inventory",
  "Pickup schedule",
  "Distributors",
  "Weekly reports",
  "Demand planning",
  "Alerts & exceptions",
  "Connections"
];

const p = (id) => db.products.find((product) => product.id === id);
const d = (id) => db.drivers.find((driver) => driver.id === Number(id));

const active = (order) =>
  !["Collected", "Cancelled", "No-show"].includes(order.status);

const total = (order) =>
  order.lines.reduce((sum, line) => sum + line.qty, 0);

const picked = (order) =>
  order.lines.reduce((sum, line) => sum + line.picked, 0);

const reserved = (itemId) =>
  db.orders
    .filter(active)
    .flatMap((order) => order.lines)
    .filter((line) => line.item === itemId)
    .reduce((sum, line) => sum + line.qty, 0);

const time = (minute) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:` +
  `${String(minute % 60).padStart(2, "0")}`;

function toMinute(value) {
  if (!/^\d{2}:\d{2}$/.test(value)) return NaN;

  const [hours, minutes] = value.split(":").map(Number);

  if (hours > 23 || minutes > 59) return NaN;

  return hours * 60 + minutes;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T12:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function weekday(value) {
  if (!validDate(value)) return false;

  const day = new Date(`${value}T12:00:00Z`).getUTCDay();
  return day !== 0 && day !== 6;
}

function validSlot(minute) {
  return (
    Number.isInteger(minute) &&
    minute >= OPEN_MINUTE &&
    minute <= LAST_SLOT &&
    (minute - OPEN_MINUTE) % SLOT_LENGTH === 0
  );
}

/*
 * Two weekdays earlier, at the same local clock time.
 * Dates are manipulated at UTC noon to avoid host-timezone shifts.
 * Holidays are not configured in this prototype.
 */
function deadline(date, minute) {
  const result = new Date(`${date}T12:00:00Z`);
  let days = 2;

  while (days > 0) {
    result.setUTCDate(result.getUTCDate() - 1);

    if (![0, 6].includes(result.getUTCDay())) {
      days -= 1;
    }
  }

  return `${result.toISOString().slice(0, 10)}T${time(minute)}`;
}

function nextSlot(date, requestedMinute) {
  let slot = requestedMinute;

  while (
    slot <= LAST_SLOT &&
    db.orders.some(
      (order) =>
        order.date === date &&
        order.minute === slot &&
        order.status !== "Cancelled" &&
        order.status !== "No-show"
    )
  ) {
    slot += SLOT_LENGTH;
  }

  return slot <= LAST_SLOT ? slot : null;
}

function save(message) {
  if (message) {
    db.audit.unshift({
      at: new Date().toISOString(),
      text: message
    });
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    toast("Browser storage is unavailable or full. Export a backup.");
    return false;
  }

  if (message) toast(message);
  return true;
}

function toast(message) {
  clearTimeout(toastTimer);

  $("#toast").textContent = message;
  $("#toast").style.display = "block";

  toastTimer = setTimeout(() => {
    $("#toast").style.display = "none";
  }, 3500);
}

function alertDemo(text, driver = null) {
  db.alerts.unshift({
    text,
    driver,
    ack: false
  });
}

function modal(html) {
  $("#modalbody").innerHTML = html;

  if (!$("#modal").open) {
    $("#modal").showModal();
  }
}

function closeModal() {
  $("#modal").close();
}

function badge(status) {
  const warning = [
    "Picking",
    "Received",
    "Delayed",
    "No-show",
    "Low stock",
    "Inactive"
  ].includes(status);

  const className = warning
    ? "warn"
    : status === "Collected"
      ? "blue"
      : "";

  return `<span class="badge ${className}">${esc(status)}</span>`;
}

function title(heading, subtitle, buttons = "") {
  return `
    <div class="title">
      <div>
        <h1>${esc(heading)}</h1>
        <p class="sub">${esc(subtitle)}</p>
      </div>
      <div class="actions">${buttons}</div>
    </div>
  `;
}

function stat(label, value, note) {
  return `
    <div class="stat">
      <small>${esc(label)}</small>
      <strong>${esc(value)}</strong>
      <em>${esc(note)}</em>
    </div>
  `;
}

function go(destination) {
  page = destination;
  render();
}

function orderTable(orders = db.orders) {
  const sorted = [...orders].sort(
    (a, b) =>
      `${a.date}T${time(a.minute)}`
        .localeCompare(`${b.date}T${time(b.minute)}`)
  );

  return `
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Distributor</th>
            <th>Appointment</th>
            <th>Cases picked</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${sorted.map((order) => `
            <tr>
              <td>
                <b>${esc(order.id)}</b>
                <small>${esc(order.date)}</small>
              </td>
              <td>
                ${esc(order.snapName)}
                <small>Route ${esc(order.snapRoute)}</small>
              </td>
              <td>
                ${time(order.minute)}
                <small>20-minute pickup</small>
              </td>
              <td>${picked(order)} / ${total(order)}</td>
              <td>${badge(order.status)}</td>
              <td>
                <button
                  class="secondary"
                  onclick="openOrder('${order.id}')"
                >Open</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

/* Main screens */

function render() {
  $("#nav").innerHTML = pages.map((name) => `
    <button
      class="${page === name ? "active" : ""}"
      onclick="go('${name}')"
    >${esc(name)}</button>
  `).join("");

  if ($("#role").value === "Driver") {
    renderDriver();
    return;
  }

  const views = {
    "Overview": overviewView,
    "Orders & picking": ordersView,
    "Receiving & inventory": inventoryView,
    "Pickup schedule": scheduleView,
    "Distributors": distributorsView,
    "Weekly reports": reportsView,
    "Demand planning": planningView,
    "Alerts & exceptions": alertsView,
    "Connections": connectionsView
  };

  $("#app").innerHTML = (views[page] || overviewView)();

  if (page === "Pickup schedule") showSlots(DEMO_DATE);
  if (page === "Weekly reports") report();
  if (page === "Demand planning") forecast();
}

function overviewView() {
  return title(
    "A clear view of every pickup.",
    "Tuesday, December 1, 2026 • Demo operating day",
    `
      <button class="secondary" onclick="disruption()">
        Report disruption
      </button>
      <button onclick="newOrder()">+ New order</button>
    `
  ) + `
    <div class="stats">
      ${stat(
        "Active pickups",
        db.orders.filter(active).length,
        "One driver every 20 minutes"
      )}
      ${stat(
        "Cases on hand",
        db.products.reduce((sum, item) => sum + item.stock, 0),
        "Includes staged inventory"
      )}
      ${stat(
        "Orders ready",
        db.orders.filter((order) => order.status === "Ready").length,
        "Staff-confirmed readiness"
      )}
      ${stat(
        "Maximum slots / day",
        33,
        "04:00–15:00 • Weekdays"
      )}
    </div>

    <div class="grid">
      <div>
        <div class="panel">
          <div class="panelhead">
            <h2>Pickup queue</h2>
            <span class="pill">Maryland local time</span>
          </div>
          ${orderTable()}
        </div>

        <div class="panel">
          <h2>From freezer to departure</h2>
          <p class="sub">
            Receive stock · Reserve cases · Scan &amp; stage ·
            Verify · Sign BOL · Release
          </p>
        </div>
      </div>

      <div>
        <div class="panel">
          <h2>Inventory watch</h2>
          ${db.products.map((item) => {
            const available = item.stock - reserved(item.id);

            return `
              <div class="row">
                <div>
                  <b>${esc(item.id)}</b>
                  <p>${esc(item.name)}</p>
                  <span class="muted">
                    ${available} available / ${item.stock} on hand
                  </span>
                </div>
                ${badge(available < 30 ? "Low stock" : "Healthy")}
              </div>
            `;
          }).join("")}
        </div>

        <div class="panel">
          <h2>Built for the floor.</h2>
          <p class="sub">
            Scan cases, keep the queue moving, and give each
            distributor a clear pickup status.
          </p>
          <button
            style="margin-top:17px"
            onclick="previewDriver()"
          >Preview driver view</button>
        </div>
      </div>
    </div>
  `;
}

function ordersView() {
  return title(
    "Orders & picking",
    "Every case connected to an order and route.",
    `<button onclick="newOrder()">+ New order</button>`
  ) + `
    <div class="panel">${orderTable()}</div>
    <div class="notice">
      Scan demonstration: use barcodes 101001–101004.
      Keyboard-mode Bluetooth or USB scanners can enter codes
      into the scan field. Camera scanning is not included.
    </div>
  `;
}

function inventoryView() {
  return title(
    "Receiving & inventory",
    "Bon Appétit demo account • Confirm physical receipts.",
    `<button onclick="receive()">+ Receive cases</button>`
  ) + `
    <div class="panel scroll">
      <table>
        <thead>
          <tr>
            <th>Item / barcode</th>
            <th>Product</th>
            <th>Pieces / case</th>
            <th>Location</th>
            <th>On hand</th>
            <th>Reserved</th>
            <th>Available</th>
          </tr>
        </thead>
        <tbody>
          ${db.products.map((item) => `
            <tr>
              <td>
                <b>${esc(item.id)}</b>
                <small>${esc(item.barcode)}</small>
              </td>
              <td>${esc(item.name)}</td>
              <td>${item.pieces}</td>
              <td>${esc(item.location)}</td>
              <td>${item.stock}</td>
              <td>${reserved(item.id)}</td>
              <td>${item.stock - reserved(item.id)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>

    <div class="panel">
      <h2>Movement history</h2>
      ${db.audit.slice(0, 20).map((entry) => `
        <div class="row">
          <span>${esc(entry.text)}</span>
          <small>${esc(new Date(entry.at).toLocaleString())}</small>
        </div>
      `).join("") || `
        <p class="sub">
          Receive or pick cases to start the audit trail.
        </p>
      `}
    </div>
  `;
}

function scheduleView() {
  return title(
    "Pickup schedule",
    "One facility queue • Verification, loading and BOL included.",
    `<button onclick="disruption()">Report disruption</button>`
  ) + `
    <div class="panel">
      <label>
        Schedule date
        <input
          type="date"
          id="scheduleDate"
          value="${DEMO_DATE}"
          onchange="showSlots(this.value)"
        >
      </label>
      <div id="slots"></div>
    </div>
  `;
}

function distributorsView() {
  return title(
    "Distributor directory",
    "Route-linked profiles with preserved pickup history.",
    `<button onclick="driverForm()">+ Add distributor</button>`
  ) + `
    <div class="panel scroll">
      <table>
        <thead>
          <tr>
            <th>Distributor</th>
            <th>Route</th>
            <th>Email</th>
            <th>Status</th>
            <th>Manage</th>
          </tr>
        </thead>
        <tbody>
          ${db.drivers.map((driver) => `
            <tr>
              <td>${esc(driver.name)}</td>
              <td>${esc(driver.route)}</td>
              <td>${esc(driver.email)}</td>
              <td>${badge(driver.active ? "Active" : "Inactive")}</td>
              <td>
                <button
                  class="secondary"
                  onclick="driverForm(${driver.id})"
                >Edit</button>
                <button
                  class="secondary"
                  onclick="toggleDriver(${driver.id})"
                >${driver.active ? "Deactivate" : "Activate"}</button>
                <button
                  class="secondary"
                  onclick="deleteDriver(${driver.id})"
                >Delete</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function reportsView() {
  return title(
    "Weekly pickup reports",
    "Actual released quantities from finalized BOLs."
  ) + `
    <div class="panel">
      <div class="formgrid">
        <label>
          Week containing
          <input
            id="week"
            type="date"
            value="${DEMO_DATE}"
            onchange="report()"
          >
        </label>

        <label>
          Distributor
          <select id="reportdriver" onchange="report()">
            <option value="">All distributors</option>
            ${db.drivers.map((driver) => `
              <option value="${driver.id}">
                ${esc(driver.name)} • ${esc(driver.route)}
              </option>
            `).join("")}
          </select>
        </label>
      </div>

      <div class="actions">
        <button onclick="exportReport()">Download CSV</button>
        <button class="secondary" onclick="printReport()">
          Print / save PDF
        </button>
      </div>

      <div id="report" style="margin-top:20px"></div>
    </div>
  `;
}

function planningView() {
  return title(
    "Demand planning",
    "Illustrative scenario model • No live weather or trained forecast."
  ) + `
    <div class="grid">
      <div class="panel">
        <h2>Plan next week’s replenishment</h2>

        <label>
          Season / promotion adjustment (%)
          <input
            id="season"
            type="number"
            value="15"
            min="-50"
            max="100"
          >
        </label>

        <label>
          Weather-related demand adjustment (%)
          <input
            id="weather"
            type="number"
            value="-5"
            min="-50"
            max="100"
          >
        </label>

        <button onclick="forecast()">
          Calculate sample scenario
        </button>

        <div id="forecast"></div>
      </div>

      <div class="panel">
        <h2>Make assumptions visible</h2>
        <p>
          Uses fictional weekly baselines of 60, 45, 35 and
          50 cases by item. Recommendations account for
          available stock.
        </p>
        <p class="sub">
          Production forecasting needs sales, returns,
          stockouts, seasonality, lead times and weather data.
          These ranges are sample scenarios, not statistical
          confidence intervals.
        </p>
      </div>
    </div>
  `;
}

function alertsView() {
  return title(
    "Alerts & exceptions",
    "Slack message previews • Nothing is sent externally.",
    `
      <button class="secondary" onclick="noShow()">
        Record no-show
      </button>
      <button onclick="disruption()">Report disruption</button>
    `
  ) + `
    <div class="panel">
      <h2>Notification center</h2>

      ${db.alerts.map((alert, index) => `
        <div class="row">
          <div>
            <span class="pill">Slack preview</span>
            <p>${esc(alert.text)}</p>
          </div>
          <button
            class="secondary"
            onclick="ackAlert(${index})"
            ${alert.ack ? "disabled" : ""}
          >${alert.ack ? "Acknowledged" : "Acknowledge"}</button>
        </div>
      `).join("") || `<p>No notifications.</p>`}
    </div>

    <div class="panel">
      <h2>No-show fee review</h2>
      <p class="sub">
        No automatic charges. Production requires agreed
        terms, exemptions and a responsible billing party.
      </p>

      ${db.fees.map((fee, index) => `
        <div class="row">
          <div>
            <b>${esc(fee.order)}</b>
            <p>
              $${Number(fee.amount).toFixed(2)} proposed ·
              ${esc(fee.reason)}
            </p>
            <small>${esc(fee.status)}</small>
          </div>
          <button
            class="secondary"
            onclick="waiveFee(${index})"
            ${fee.status === "Waived" ? "disabled" : ""}
          >${fee.status === "Waived" ? "Waived" : "Waive fee"}</button>
        </div>
      `).join("") || `<p>No fees pending.</p>`}
    </div>
  `;
}

function connectionsView() {
  const integrations = [
    [
      "Product & route API",
      "Import item numbers, barcodes, pieces per case, and routes."
    ],
    [
      "Order & fulfillment API",
      "Receive orders and export released quantities and BOL references."
    ],
    [
      "Slack notifications",
      "Private driver updates and operational exception alerts."
    ]
  ];

  return title(
    "Independent by design.",
    "API-ready concept • Data stays in this browser."
  ) + `
    <div class="tiles">
      ${integrations.map(([name, description]) => `
        <div class="tile">
          <span class="badge warn">Not connected</span>
          <h2 style="margin-top:18px">${esc(name)}</h2>
          <p>${esc(description)}</p>
          <button class="secondary" onclick="apiDemo()">
            View sample payload
          </button>
        </div>
      `).join("")}
    </div>

    <div class="panel" style="margin-top:20px">
      <h2>Demo data & backup</h2>

      <div class="actions">
        <button onclick="exportBackup()">Export backup</button>
        <button
          class="secondary"
          onclick="document.querySelector('#restore').click()"
        >Restore backup</button>
        <button class="danger" onclick="resetDemo()">
          Reset demo
        </button>
      </div>

      <input
        hidden
        style="display:none"
        type="file"
        id="restore"
        accept=".json,application/json"
        onchange="restore(this.files[0])"
      >

      <p class="sub" style="margin-top:18px">
        Role switching demonstrates views; it is not authentication.
        Production requires server-side access control, shared
        storage, and secure integration credentials.
      </p>

      <p>
        <a
          href="https://nofaaifactory.com"
          target="_blank"
          rel="noopener"
        >Explore NOFA AI Factory</a>
      </p>
    </div>
  `;
}

/* Orders and scheduling */

function newOrder() {
  const drivers = db.drivers.filter((driver) => driver.active);

  if (!drivers.length) {
    toast("Add an active distributor first.");
    return;
  }

  pendingOrder = null;

  modal(`
    <h2>Create pickup order</h2>
    <p class="sub">
      Demo submission clock defaults to November 27, 2026.
      Two weekdays’ notice is required.
    </p>

    <form onsubmit="event.preventDefault();createOrder()">
      <div class="formgrid">
        <label>
          Distributor
          <select id="nd">
            ${drivers.map((driver) => `
              <option value="${driver.id}">
                ${esc(driver.name)} • Route ${esc(driver.route)}
              </option>
            `).join("")}
          </select>
        </label>

        <label>
          Submitted at (Maryland time)
          <input
            id="submitted"
            type="datetime-local"
            value="${DEMO_SUBMITTED}"
            required
          >
        </label>

        <label>
          Pickup date
          <input
            id="date"
            type="date"
            value="${DEMO_DATE}"
            required
          >
        </label>

        <label>
          Requested time
          <input
            id="time"
            type="time"
            value="07:00"
            step="1200"
            min="04:00"
            max="14:40"
            required
          >
        </label>
      </div>

      <h2>Cases by item</h2>

      ${db.products.map((item) => `
        <label>
          ${esc(item.id)} · ${esc(item.name)}
          · ${item.stock - reserved(item.id)} available
          <input
            id="q${item.id}"
            type="number"
            min="0"
            step="1"
            value="0"
            required
          >
        </label>
      `).join("")}

      <button>Review order & appointment</button>

      <p class="muted">
        An occupied slot moves the proposed appointment to the
        next available slot. You review it before confirming.
        Holidays and breaks are not configured.
      </p>
    </form>
  `);

  if ($("#role").value === "Driver") {
    const driverId = Number(
      $("#driverSelect")?.value || selectedDriver
    );

    if (drivers.some((driver) => driver.id === driverId)) {
      $("#nd").value = String(driverId);
      $("#nd").disabled = true;
    }
  }
}

function createOrder() {
  const date = $("#date").value;
  const requested = toMinute($("#time").value);
  const submitted = $("#submitted").value;
  const driver = d($("#nd").value);

  if (!driver?.active) {
    toast("Choose an active distributor.");
    return;
  }

  if (!weekday(date) || !validSlot(requested)) {
    toast(
      "Choose a weekday slot from 04:00 to 14:40 " +
      "in 20-minute steps."
    );
    return;
  }

  if (
    !submitted ||
    !validDate(submitted.slice(0, 10)) ||
    !Number.isFinite(toMinute(submitted.slice(11, 16)))
  ) {
    toast("Enter a valid submission date and time.");
    return;
  }

  if (submitted > deadline(date, requested)) {
    toast(
      "Deadline missed: submit by " +
      deadline(date, requested).replace("T", " ")
    );
    return;
  }

  const lines = db.products.map((item) => ({
    item: item.id,
    qty: Number($("#q" + item.id).value),
    picked: 0
  }));

  if (lines.some((line) =>
    !Number.isInteger(line.qty) || line.qty < 0
  )) {
    toast("Case quantities must be whole numbers of zero or more.");
    return;
  }

  const requestedLines = lines.filter((line) => line.qty > 0);

  if (!requestedLines.length) {
    toast("Enter at least one case.");
    return;
  }

  if (requestedLines.some((line) =>
    line.qty > p(line.item).stock - reserved(line.item)
  )) {
    toast("Insufficient available stock. Review case quantities.");
    return;
  }

  /*
   * Production submission timestamps must come from the server.
   * This prevents backdated demo requests from jumping the queue.
   */
  const latest = db.orders
    .filter((order) => order.date === date)
    .map((order) => order.submitted)
    .sort()
    .at(-1);

  if (latest && submitted < latest) {
    toast(
      "Use a submission time after the existing demo orders. " +
      "Earlier submissions retain priority."
    );
    return;
  }

  const minute = nextSlot(date, requested);

  if (minute === null) {
    toast("No remaining slots that day. Choose another date.");
    return;
  }

  pendingOrder = {
    driver: driver.id,
    date,
    requested,
    minute,
    submitted,
    lines: requestedLines,
    snapName: driver.name,
    snapRoute: driver.route
  };

  modal(`
    <h2>Review pickup appointment</h2>
    <p>
      <b>${esc(driver.name)}</b> · Route ${esc(driver.route)}<br>
      Pickup date: ${esc(date)}<br>
      Requested: <b>${time(requested)}</b><br>
      Proposed appointment: <b>${time(minute)}</b>
    </p>

    ${minute !== requested ? `
      <div class="notice">
        The requested slot is occupied.
        Please confirm the next available appointment.
      </div>
    ` : ""}

    <table>
      <tr><th>Item</th><th>Cases</th></tr>
      ${requestedLines.map((line) => `
        <tr>
          <td>${esc(p(line.item).name)}</td>
          <td>${line.qty}</td>
        </tr>
      `).join("")}
    </table>

    <p class="muted">
      Confirmation reserves inventory and creates the order.
      Readiness still requires warehouse confirmation.
    </p>

    <button onclick="confirmOrder()">
      Confirm order & appointment
    </button>
  `);
}

function confirmOrder() {
  if (!pendingOrder) return;

  const candidate = pendingOrder;

  if (!d(candidate.driver)?.active) {
    toast("Distributor is no longer active.");
    return;
  }

  if (nextSlot(candidate.date, candidate.minute) !== candidate.minute) {
    toast("Appointment availability changed. Create the order again.");
    return;
  }

  if (candidate.lines.some((line) =>
    line.qty > p(line.item).stock - reserved(line.item)
  )) {
    toast("Stock availability changed. Create the order again.");
    return;
  }

  const highestId = Math.max(
    1000,
    ...db.orders.map((order) =>
      Number(order.id.replace("DF-", "")) || 1000
    )
  );

  const order = {
    ...candidate,
    id: `DF-${highestId + 1}`,
    status: "Received",
    door: "",
    arrived: false
  };

  db.orders.push(order);
  pendingOrder = null;

  alertDemo(
    `${order.id}: ${order.snapName} requested ` +
    `${time(order.requested)}; confirmed ${order.date} ` +
    `${time(order.minute)}.`,
    order.driver
  );

  save(`${order.id}: order reserved; appointment ${time(order.minute)}`);
  closeModal();
  render();

  if ($("#role").value !== "Driver") {
    openOrder(order.id);
  }
}

function openOrder(id) {
  const order = db.orders.find((entry) => entry.id === id);
  if (!order) return;

  selected = id;

  modal(`
    <h2>${esc(order.id)} · ${esc(order.snapName)}</h2>

    <p class="sub">
      Route ${esc(order.snapRoute)} · ${esc(order.date)}
      at ${time(order.minute)} · ${badge(order.status)}
    </p>

    <div class="notice good">
      ${picked(order)} of ${total(order)} cases staged.
      Stock leaves custody only at final release.
    </div>

    <div class="scroll">
      <table>
        <tr><th>Item</th><th>Ordered</th><th>Picked</th></tr>
        ${order.lines.map((line) => `
          <tr>
            <td>
              ${esc(line.item)}
              <small>${esc(p(line.item).name)}</small>
            </td>
            <td>${line.qty}</td>
            <td>${line.picked}</td>
          </tr>
        `).join("")}
      </table>
    </div>

    ${active(order) ? `
      <form onsubmit="event.preventDefault();scanPick()">
        <label style="margin-top:15px">
          Scan one case (barcode)
          <input
            id="scan"
            placeholder="e.g. 101001"
            autocomplete="off"
            autofocus
          >
        </label>
        <button>Record scan</button>
      </form>

      <p class="muted">
        Use a keyboard-mode Bluetooth/USB scanner or type a
        demo barcode. Each submission counts one case.
      </p>

      <div class="actions">
        <button class="secondary" onclick="markReady()">
          Confirm ready
        </button>
        <button
          class="secondary"
          onclick="checkin('${order.id}')"
        >Driver check-in</button>
        <button
          class="secondary"
          onclick="bolForm('${order.id}')"
        >Verify & sign BOL</button>
        <button
          class="secondary"
          onclick="label('${order.id}')"
        >Pallet label</button>
      </div>
    ` : order.bol ? `
      <button
        style="margin-top:15px"
        onclick="showBOL('${order.id}')"
      >View BOL</button>
    ` : `<p>This order is closed without a completed BOL.</p>`}
  `);
}

function scanPick() {
  const order = db.orders.find((entry) => entry.id === selected);

  if (!order || !active(order)) {
    toast("This order is closed.");
    return;
  }

  const product = db.products.find(
    (item) => item.barcode === $("#scan").value.trim()
  );

  if (!product) {
    toast("Unknown barcode. Nothing recorded.");
    return;
  }

  const line = order.lines.find(
    (entry) => entry.item === product.id
  );

  if (!line) {
    toast("Wrong product for this order.");
    return;
  }

  if (line.picked >= line.qty) {
    toast("Ordered quantity reached. Excess scan blocked.");
    return;
  }

  line.picked += 1;
  order.status = "Picking";

  save(
    `${order.id}: picked 1 case ${product.id} ` +
    "• Demo warehouse operator"
  );

  closeModal();
  render();
  openOrder(order.id);
}

function markReady() {
  const order = db.orders.find((entry) => entry.id === selected);

  if (!order || !active(order)) return;

  if (picked(order) !== total(order)) {
    toast(
      "Picking incomplete. Finish scanning or record a " +
      "supervisor-approved discrepancy during BOL verification."
    );
    return;
  }

  order.status = "Ready";

  alertDemo(
    `${order.id}: ready for ${order.snapName}, ` +
    `${order.date} at ${time(order.minute)}.`,
    order.driver
  );

  save(`${order.id}: staff confirmed readiness`);
  closeModal();
  render();
  openOrder(order.id);
}

function checkin(id) {
  const order = db.orders.find((entry) => entry.id === id);

  if (!order || !active(order)) {
    toast("Order is closed.");
    return;
  }

  if (order.arrived) {
    toast("Arrival already recorded.");
    return;
  }

  order.arrived = true;

  alertDemo(
    `${order.snapName} arrived for ${order.id}. ` +
    "Dispatch: confirm door assignment.",
    order.driver
  );

  save(`${order.id}: driver checked in`);

  if ($("#role").value === "Driver") driverCards();
}

function label(id) {
  const order = db.orders.find((entry) => entry.id === id);
  if (!order) return;

  modal(`
    <div class="printlabel">
      <p>DEPOTFLOW • PALLET LABEL</p>
      <strong>${esc(order.id)}</strong>
      <h2>${esc(order.snapName)}</h2>
      <p>
        Route ${esc(order.snapRoute)} · Bon Appétit demo
      </p>
      <p>
        ${esc(order.date)} · ${time(order.minute)}<br>
        ${picked(order)} cases staged
      </p>
      <p>Match this order number at pickup.</p>
    </div>

    <button style="margin:15px 0" onclick="window.print()">
      Print label
    </button>
  `);
}

function showSlots(date) {
  if (!weekday(date)) {
    $("#slots").innerHTML = "<p>Choose a valid weekday. Weekends are closed.</p>";
    return;
  }

  const orders = db.orders.filter(
    (order) => order.date === date && active(order)
  );

  $("#slots").innerHTML = Array.from({ length: 33 }, (_, index) => {
    const minute = OPEN_MINUTE + index * SLOT_LENGTH;
    const order = orders.find((entry) => entry.minute === minute);

    return `
      <div class="row">
        <div class="split">
          <span class="time">${time(minute)}</span>
          <div>
            ${order ? `
              <b>${esc(order.snapName)}</b>
              <p>
                ${esc(order.id)} · Route ${esc(order.snapRoute)}
                · ${total(order)} cases
              </p>
            ` : `<span class="muted">Available</span>`}
          </div>
        </div>

        ${order ? `
          <div class="actions">
            ${badge(order.status)}
            <button
              class="secondary"
              onclick="assignDoor('${order.id}')"
            >${order.door ? "Door " + esc(order.door) : "Assign door"}</button>
          </div>
        ` : ""}
      </div>
    `;
  }).join("");
}

function assignDoor(id) {
  const order = db.orders.find((entry) => entry.id === id);
  if (!order) return;

  const answer = prompt("Door / gate number", order.door || "1");
  const door = answer?.trim();

  if (!door) return;

  order.door = door;

  alertDemo(
    `${order.snapName}: ${order.id}, assigned door ${door}. ` +
    "Proceed when directed by staff.",
    order.driver
  );

  save(`${order.id}: door ${door} assigned`);
  render();
}

function disruption() {
  modal(`
    <h2>Report an operational delay</h2>

    <form onsubmit="event.preventDefault();applyDelay()">
      <label>
        Affected date
        <input
          type="date"
          id="delaydate"
          value="${DEMO_DATE}"
          required
        >
      </label>

      <label>
        Appointments from
        <input
          type="time"
          id="delayfrom"
          value="07:00"
          required
        >
      </label>

      <label>
        Delay in minutes (20-minute increments)
        <input
          id="delay"
          type="number"
          min="20"
          step="20"
          value="20"
          required
        >
      </label>

      <label>
        Reason
        <input
          id="reason"
          value="Equipment temporarily unavailable"
          required
        >
      </label>

      <button>Approve delay & preview alerts</button>
    </form>

    <p class="muted">
      Appointments beyond closing are not moved automatically.
      No external messages are sent.
    </p>
  `);
}

function applyDelay() {
  const date = $("#delaydate").value;
  const from = toMinute($("#delayfrom").value);
  const delay = Number($("#delay").value);
  const reason = $("#reason").value.trim();

  if (
    !weekday(date) ||
    !Number.isFinite(from) ||
    !Number.isInteger(delay) ||
    delay < SLOT_LENGTH ||
    delay % SLOT_LENGTH !== 0 ||
    !reason
  ) {
    toast("Enter a valid date, start time, reason and delay.");
    return;
  }

  const affected = db.orders.filter(
    (order) =>
      order.date === date &&
      order.minute >= from &&
      active(order)
  );

  if (!affected.length) {
    toast("No affected appointments.");
    return;
  }

  if (affected.some((order) => order.minute + delay > LAST_SLOT)) {
    toast(
      "This delay would exceed closing. " +
      "A supervisor must arrange another date."
    );
    return;
  }

  affected.forEach((order) => {
    const previous = time(order.minute);
    order.minute += delay;

    alertDemo(
      `${order.snapName} • ${order.id}: ${reason}. ` +
      `Original ${previous}; revised ${time(order.minute)} ` +
      `on ${date}. Please acknowledge before departure.`,
      order.driver
    );
  });

  save(`${affected.length} appointments delayed ${delay} minutes`);
  closeModal();
  render();
}

/* Receiving */

function receive() {
  modal(`
    <h2>Receive inventory</h2>
    <p>Bon Appétit demo · Physical receipt</p>

    <form onsubmit="event.preventDefault();receiveScan()">
      <label>
        Delivery reference
        <input id="delivery" value="IN-2041" required>
      </label>

      <label>
        Scan case barcode
        <input
          id="receivecode"
          placeholder="101001"
          required
          autocomplete="off"
        >
      </label>

      <button>Receive one case</button>
    </form>

    <p class="muted">
      Each scan adds one case. Sample codes:
      101001, 101002, 101003, 101004.
    </p>

    <div id="received" role="status"></div>
  `);
}

function receiveScan() {
  const product = db.products.find(
    (item) => item.barcode === $("#receivecode").value.trim()
  );

  const reference = $("#delivery").value.trim();

  if (!reference) {
    toast("Enter a delivery reference.");
    return;
  }

  if (!product) {
    toast("Unknown barcode. Inventory unchanged.");
    return;
  }

  product.stock += 1;

  save(
    `Received 1 case ${product.id} at ${product.location} ` +
    `• ${reference} • Demo receiving operator`
  );

  $("#received").textContent =
    `${product.name}: ${product.stock} cases now on hand.`;

  $("#receivecode").value = "";
  $("#receivecode").focus();

  render();
}

/* BOL verification and release */

function bolForm(id) {
  const order = db.orders.find((entry) => entry.id === id);

  if (!order || !active(order)) return;

  modal(`
    <h2>Verify & sign · ${esc(id)}</h2>

    <p class="sub">
      Released cases are based on recorded scans.
      This is a demonstration BOL, not a production shipping document.
    </p>

    <table>
      <tr><th>Item</th><th>Ordered</th><th>Scanned</th></tr>
      ${order.lines.map((line) => `
        <tr>
          <td>${esc(line.item)}</td>
          <td>${line.qty}</td>
          <td>${line.picked}</td>
        </tr>
      `).join("")}
    </table>

    <form onsubmit="event.preventDefault();release('${order.id}')">
      <label style="margin-top:15px">
        Discrepancy explanation
        <textarea id="notes"></textarea>
      </label>

      <label>
        Supervisor typed signature
        (required when quantities differ)
        <input id="supervisor">
      </label>

      <label>
        Driver typed signature
        <input id="signature" required>
      </label>

      <label>
        <input id="verified" type="checkbox" required>
        Cases verified and loading completed
      </label>

      <button>Finalize BOL & release stock</button>
    </form>
  `);
}

function release(id) {
  const order = db.orders.find((entry) => entry.id === id);

  if (!order || !active(order) || order.bol) {
    toast("Order is already closed.");
    return;
  }

  const signature = $("#signature").value.trim();
  const supervisor = $("#supervisor").value.trim();
  const notes = $("#notes").value.trim();

  if (!signature || !$("#verified").checked) {
    toast("Driver signature and verification are required.");
    return;
  }

  if (!picked(order)) {
    toast("Scan actual cases before release.");
    return;
  }

  const mismatch = order.lines.some(
    (line) => line.qty !== line.picked
  );

  if (mismatch && (!supervisor || !notes)) {
    toast(
      "A discrepancy requires an explanation and " +
      "supervisor signature."
    );
    return;
  }

  if (order.lines.some((line) => line.picked > p(line.item).stock)) {
    toast("Insufficient recorded stock. Supervisor review required.");
    return;
  }

  order.bol = {
    id: `BOL-${order.id}`,
    signature,
    supervisor,
    notes,
    at: new Date().toISOString(),
    lines: order.lines.map((line) => ({
      ...line,
      pieces: p(line.item).pieces,
      name: p(line.item).name
    }))
  };

  order.lines.forEach((line) => {
    p(line.item).stock -= line.picked;
  });

  order.status = "Collected";

  alertDemo(
    `${order.id}: pickup completed. ` +
    `${order.bol.id} is available for weekly settlement.`,
    order.driver
  );

  save(
    `${order.id}: ${picked(order)} cases released; BOL finalized`
  );

  closeModal();
  render();
  showBOL(id);
}

function showBOL(id) {
  const order = db.orders.find((entry) => entry.id === id);

  if (!order?.bol) {
    toast("No finalized BOL for this order.");
    return;
  }

  const bol = order.bol;

  modal(`
    <p class="eyebrow">DEPOTFLOW • DEMONSTRATION DOCUMENT</p>
    <h2>Bill of lading · ${esc(bol.id)}</h2>

    <p>
      Shipper: Bon Appétit demo<br>
      Facility: North Harbor demo warehouse<br>
      Distributor: ${esc(order.snapName)}
      · Route ${esc(order.snapRoute)}<br>
      Pickup: ${esc(order.date)} ${time(order.minute)}
    </p>

    <div class="scroll">
      <table>
        <tr>
          <th>Item</th>
          <th>Ordered</th>
          <th>Released</th>
          <th>Pieces / case</th>
        </tr>
        ${bol.lines.map((line) => `
          <tr>
            <td>
              ${esc(line.item)}
              <small>${esc(line.name)}</small>
            </td>
            <td>${line.qty}</td>
            <td>${line.picked}</td>
            <td>${line.pieces}</td>
          </tr>
        `).join("")}
      </table>
    </div>

    <p>Discrepancies: ${esc(bol.notes) || "None"}</p>

    <p>
      Driver signature: ${esc(bol.signature)}<br>
      Supervisor: ${esc(bol.supervisor) || "Not required"}<br>
      Recorded: ${esc(bol.at)}
    </p>

    <p class="muted">
      Warehouse copy retained in this browser.
      Print or save copies for the driver and weekly settlement.
      Typed signatures simulate the production signature workflow.
    </p>

    <button onclick="window.print()">Print / save PDF</button>
    <hr>
  `);
}

/* Distributor directory */

function driverForm(id) {
  const driver = d(id) || {
    name: "",
    route: "",
    email: ""
  };

  modal(`
    <h2>${id ? "Edit" : "Add"} distributor</h2>

    <form onsubmit="event.preventDefault();saveDriver(${id || 0})">
      <label>
        Name
        <input id="dn" required value="${esc(driver.name)}">
      </label>

      <label>
        Bon Appétit route number
        <input id="dr" required value="${esc(driver.route)}">
      </label>

      <label>
        Email
        <input
          id="de"
          type="email"
          required
          value="${esc(driver.email)}"
        >
      </label>

      <button>Save distributor</button>
    </form>
  `);
}

function saveDriver(id) {
  const values = {
    name: $("#dn").value.trim(),
    route: $("#dr").value.trim(),
    email: $("#de").value.trim()
  };

  if (!values.name || !values.route || !values.email) {
    toast("Name, route and email are required.");
    return;
  }

  if (id) {
    Object.assign(d(id), values);
  } else {
    db.drivers.push({
      ...values,
      id: Math.max(0, ...db.drivers.map((driver) => driver.id)) + 1,
      active: true
    });
  }

  save("Distributor saved; historical order details preserved");
  closeModal();
  render();
}

function toggleDriver(id) {
  const driver = d(id);
  if (!driver) return;

  driver.active = !driver.active;
  save("Distributor status updated");
  render();
}

function deleteDriver(id) {
  if (db.orders.some((order) => order.driver === id)) {
    toast(
      "Order history exists. Deactivate this distributor instead."
    );
    return;
  }

  if (!confirm("Delete this unused distributor?")) return;

  db.drivers = db.drivers.filter((driver) => driver.id !== id);

  if (selectedDriver === id) {
    selectedDriver = db.drivers[0]?.id ?? null;
  }

  save("Unused distributor deleted");
  render();
}

/* Weekly reports */

const heads = [
  "Pickup date",
  "Distributor",
  "Route",
  "BOL",
  "Item",
  "Product",
  "Cases",
  "Pieces/case",
  "Total pieces",
  "Discrepancy"
];

function reportData() {
  const value = $("#week").value;
  if (!validDate(value)) return [];

  const date = new Date(`${value}T12:00:00Z`);
  const day = date.getUTCDay();

  date.setUTCDate(date.getUTCDate() - (day === 0 ? 6 : day - 1));
  const start = date.toISOString().slice(0, 10);

  date.setUTCDate(date.getUTCDate() + 6);
  const end = date.toISOString().slice(0, 10);

  const driverId = $("#reportdriver").value;

  return db.orders
    .filter((order) =>
      order.bol &&
      order.date >= start &&
      order.date <= end &&
      (!driverId || order.driver === Number(driverId))
    )
    .flatMap((order) =>
      order.bol.lines.map((line) => [
        order.date,
        order.snapName,
        order.snapRoute,
        order.bol.id,
        line.item,
        line.name,
        line.picked,
        line.pieces,
        line.picked * line.pieces,
        order.bol.notes
      ])
    );
}

function reportHTML(rows) {
  if (!rows.length) {
    return `
      <div class="notice">
        No completed pickups in this period.
        Finalize an order’s BOL to populate the report.
      </div>
    `;
  }

  return `
    <div class="scroll">
      <table>
        <tr>${heads.map((heading) => `<th>${esc(heading)}</th>`).join("")}</tr>
        ${rows.map((row) => `
          <tr>
            ${row.map((value) => `<td>${esc(value)}</td>`).join("")}
          </tr>
        `).join("")}
      </table>
    </div>

    <p>
      <b>
        ${rows.reduce((sum, row) => sum + row[6], 0)} cases ·
        ${rows.reduce((sum, row) => sum + row[8], 0)} pieces
      </b>
    </p>
  `;
}

function report() {
  $("#report").innerHTML = reportHTML(reportData());
}

function csvCell(value) {
  let text = String(value ?? "");

  // Prevent spreadsheet formulas in user-entered text fields.
  if (/^[=+\-@\t\r]/.test(text)) {
    text = "'" + text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

function exportReport() {
  const csv = [heads, ...reportData()]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");

  download(
    "DepotFlow-weekly-pickups.csv",
    "\uFEFF" + csv,
    "text/csv;charset=utf-8"
  );
}

function printReport() {
  modal(`
    <h2>Weekly pickup report</h2>
    ${reportHTML(reportData())}
    <button onclick="window.print()">Print / save PDF</button>
  `);
}

/* Forecast scenario */

function forecast() {
  const season = Number($("#season").value);
  const weather = Number($("#weather").value);

  if (
    !Number.isFinite(season) ||
    !Number.isFinite(weather) ||
    season < -50 ||
    season > 100 ||
    weather < -50 ||
    weather > 100
  ) {
    toast("Use adjustments between -50% and 100%.");
    return;
  }

  const factor = 1 + (season + weather) / 100;
  const baseline = [60, 45, 35, 50];

  $("#forecast").innerHTML = db.products.map((item, index) => {
    const demand = Math.round((baseline[index] || 40) * factor);
    const available = item.stock - reserved(item.id);
    const replenishment = Math.max(0, demand - available);

    return `
      <div class="row">
        <div>
          <b>${esc(item.name)}</b>
          <p>
            Sample demand: ${demand} cases
            (scenario range ${Math.floor(demand * 0.8)}–${Math.ceil(demand * 1.2)})
          </p>
          <span class="muted">Available: ${available}</span>
        </div>

        <span class="badge ${replenishment ? "warn" : ""}">
          Add ${replenishment}
        </span>
      </div>
    `;
  }).join("");
}

/* Alerts and no-shows */

function ackAlert(index) {
  if (!db.alerts[index]) return;

  db.alerts[index].ack = true;
  save("Demo notification acknowledged");
  render();
}

function waiveFee(index) {
  if (!db.fees[index]) return;

  db.fees[index].status = "Waived";
  save(`${db.fees[index].order}: proposed fee waived`);
  render();
}

function noShow() {
  const orders = db.orders.filter(active);

  if (!orders.length) {
    toast("No active orders available.");
    return;
  }

  modal(`
    <h2>No-show review</h2>

    <form onsubmit="event.preventDefault();recordNoShow()">
      <label>
        Order
        <select id="ns">
          ${orders.map((order) => `
            <option value="${order.id}">
              ${esc(order.id)} · ${esc(order.snapName)}
            </option>
          `).join("")}
        </select>
      </label>

      <label>
        Proposed fee ($)
        <input
          id="fee"
          type="number"
          min="0"
          step="0.01"
          value="0"
          required
        >
      </label>

      <label>
        Reason / policy reference
        <input id="feereason" required>
      </label>

      <label>
        <input id="returnconfirmed" type="checkbox" required>
        Any staged cases have been returned to their storage locations
      </label>

      <button>Record for supervisor review</button>
    </form>

    <p class="muted">
      This releases the order’s reservation.
      No funds are collected.
    </p>
  `);
}

function recordNoShow() {
  const order = db.orders.find(
    (entry) => entry.id === $("#ns").value
  );

  const amount = Number($("#fee").value);
  const reason = $("#feereason").value.trim();

  if (
    !order ||
    !active(order) ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    !reason ||
    !$("#returnconfirmed").checked
  ) {
    toast("Complete the no-show details and stock-return confirmation.");
    return;
  }

  order.status = "No-show";

  db.fees.push({
    order: order.id,
    amount,
    reason,
    status: "Pending supervisor review"
  });

  save(
    `${order.id}: no-show recorded; staged stock return ` +
    "confirmed and reservation released"
  );

  closeModal();
  render();
}

/* Driver demonstration */

function previewDriver() {
  $("#role").value = "Driver";
  $("#role").dispatchEvent(new Event("change"));
}

function renderDriver() {
  if (!d(selectedDriver)) {
    selectedDriver = db.drivers[0]?.id ?? null;
  }

  $("#app").innerHTML = title(
    "Your next pickup.",
    "Driver demonstration • Select a profile to explore its orders.",
    `<button onclick="newOrder()">+ Place an order</button>`
  ) + `
    <div class="panel">
      <label>
        Demo distributor
        <select
          id="driverSelect"
          onchange="selectedDriver=Number(this.value);driverCards()"
        >
          ${db.drivers.map((driver) => `
            <option
              value="${driver.id}"
              ${driver.id === selectedDriver ? "selected" : ""}
            >
              ${esc(driver.name)} • ${esc(driver.route)}
            </option>
          `).join("")}
        </select>
      </label>

      <div id="driverCards"></div>
    </div>
  `;

  driverCards();
}

function driverCards() {
  const driverId = Number($("#driverSelect").value);
  selectedDriver = driverId;

  const orders = db.orders
    .filter((order) => order.driver === driverId)
    .sort((a, b) =>
      `${a.date}T${time(a.minute)}`
        .localeCompare(`${b.date}T${time(b.minute)}`)
    );

  $("#driverCards").innerHTML = orders.map((order) => `
    <div class="panel">
      <div class="panelhead">
        <h2>${esc(order.id)}</h2>
        ${badge(order.status)}
      </div>

      <div class="bigtime">${time(order.minute)}</div>

      <p>
        ${esc(order.date)} · 20-minute appointment<br>
        Door / gate:
        <b>${esc(order.door) || "Awaiting assignment"}</b>
      </p>

      <p>${picked(order)} / ${total(order)} cases staged</p>

      <progress
        value="${picked(order)}"
        max="${total(order)}"
      ></progress>

      <div class="actions" style="margin-top:20px">
        ${active(order) ? `
          <button onclick="checkin('${order.id}')">
            ${order.arrived ? "Arrival recorded" : "I’m here"}
          </button>
        ` : ""}

        ${order.bol ? `
          <button onclick="showBOL('${order.id}')">
            View / download BOL
          </button>
        ` : ""}
      </div>

      <p class="muted">
        ${
          order.status === "Ready"
            ? "Warehouse staff confirmed your order is ready."
            : order.status === "Collected"
              ? "Your pickup is complete."
              : "Readiness requires warehouse staff confirmation."
        }
      </p>
    </div>
  `).join("") || "<p>No orders for this distributor.</p>";
}

/* API preview and backup */

function apiDemo() {
  const payload = {
    event: "pickup.completed",
    idempotency_key: "demo-DF-1001-v1",
    account: "Bon Appetit demo",
    order: "DF-1001",
    route: "878",
    items: [
      {
        item: "BA101",
        cases: 12,
        pieces_per_case: 12
      }
    ],
    bol_reference: "BOL-DF-1001"
  };

  modal(`
    <h2>Sample API exchange</h2>
    <p class="sub">
      Design illustration only. No endpoint is connected.
    </p>
    <pre style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(
      JSON.stringify(payload, null, 2)
    )}</pre>
  `);
}

function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = name;

  document.body.append(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportBackup() {
  download(
    "DepotFlow-backup.json",
    JSON.stringify(db, null, 2),
    "application/json"
  );
}

function validateBackup(value) {
  const arrays = [
    "products",
    "drivers",
    "orders",
    "alerts",
    "audit",
    "fees"
  ];

  if (!value || !arrays.every((key) => Array.isArray(value[key]))) {
    return false;
  }

  const safeText = (text) =>
    typeof text === "string" && text.length <= 5000;

  const integer = (number) =>
    Number.isSafeInteger(number) && number >= 0;

  const unique = (values) =>
    new Set(values).size === values.length;

  if (!value.products.every((item) =>
    /^BA\d+$/.test(item.id) &&
    safeText(item.name) &&
    safeText(item.barcode) &&
    safeText(item.location) &&
    integer(item.stock) &&
    integer(item.pieces) &&
    item.pieces > 0
  )) return false;

  if (!unique(value.products.map((item) => item.id))) return false;
  if (!unique(value.products.map((item) => item.barcode))) return false;

  if (!value.drivers.every((driver) =>
    integer(driver.id) &&
    driver.id > 0 &&
    safeText(driver.name) &&
    safeText(driver.route) &&
    safeText(driver.email) &&
    typeof driver.active === "boolean"
  )) return false;

  if (!unique(value.drivers.map((driver) => driver.id))) return false;

  const productIds = new Set(value.products.map((item) => item.id));
  const driverIds = new Set(value.drivers.map((driver) => driver.id));
  const statuses = new Set([
    "Received",
    "Picking",
    "Ready",
    "Collected",
    "Cancelled",
    "No-show",
    "Delayed"
  ]);

  if (!value.orders.every((order) => {
    if (
      !/^DF-\d+$/.test(order.id) ||
      !driverIds.has(order.driver) ||
      !validDate(order.date) ||
      !validSlot(order.minute) ||
      !validSlot(order.requested) ||
      !statuses.has(order.status) ||
      !safeText(order.snapName) ||
      !safeText(order.snapRoute) ||
      !safeText(order.door) ||
      !safeText(order.submitted) ||
      !Array.isArray(order.lines) ||
      !order.lines.length
    ) return false;

    if (!unique(order.lines.map((line) => line.item))) return false;

    if (!order.lines.every((line) =>
      productIds.has(line.item) &&
      integer(line.qty) &&
      line.qty > 0 &&
      integer(line.picked) &&
      line.picked <= line.qty
    )) return false;

    if (order.status === "Collected" && !order.bol) return false;

    if (order.bol) {
      const bol = order.bol;

      if (
        order.status !== "Collected" ||
        !safeText(bol.id) ||
        !safeText(bol.signature) ||
        !safeText(bol.supervisor) ||
        !safeText(bol.notes) ||
        !safeText(bol.at) ||
        !Array.isArray(bol.lines)
      ) return false;

      if (!bol.lines.every((line) =>
        productIds.has(line.item) &&
        safeText(line.name) &&
        integer(line.qty) &&
        integer(line.picked) &&
        line.picked <= line.qty &&
        integer(line.pieces) &&
        line.pieces > 0
      )) return false;
    }

    return true;
  })) return false;

  if (!unique(value.orders.map((order) => order.id))) return false;

  const occupied = value.orders
    .filter((order) =>
      order.status !== "Cancelled" && order.status !== "No-show"
    )
    .map((order) => `${order.date}/${order.minute}`);

  if (!unique(occupied)) return false;

  for (const item of value.products) {
    const committed = value.orders
      .filter(active)
      .flatMap((order) => order.lines)
      .filter((line) => line.item === item.id)
      .reduce((sum, line) => sum + line.qty, 0);

    if (committed > item.stock) return false;
  }

  if (!value.alerts.every((alert) =>
    safeText(alert.text) && typeof alert.ack === "boolean"
  )) return false;

  if (!value.audit.every((entry) =>
    safeText(entry.text) &&
    safeText(entry.at) &&
    !Number.isNaN(Date.parse(entry.at))
  )) return false;

  if (!value.fees.every((fee) =>
    /^DF-\d+$/.test(fee.order) &&
    Number.isFinite(fee.amount) &&
    fee.amount >= 0 &&
    safeText(fee.reason) &&
    safeText(fee.status)
  )) return false;

  return true;
}

async function restore(file) {
  if (!file) return;

  if (file.size > 5 * 1024 * 1024) {
    toast("Backup is too large. Maximum size is 5 MB.");
    return;
  }

  try {
    const imported = JSON.parse(await file.text());

    if (!validateBackup(imported)) {
      toast("Invalid or inconsistent DepotFlow backup.");
      return;
    }

    if (!confirm("Replace local demo data with this backup?")) {
      return;
    }

    db = imported;
    selectedDriver = db.drivers[0]?.id ?? null;
    pendingOrder = null;

    save("Backup restored");
    render();
  } catch {
    toast("Unable to read this backup file.");
  }
}

function resetDemo() {
  if (!confirm("Reset all local demo changes?")) return;

  db = seed();
  selectedDriver = db.drivers[0]?.id ?? null;
  pendingOrder = null;

  save("Demo reset");
  render();
}

/* Initialization */

$("#role").onchange = () => {
  if ($("#role").value === "Market Manager") {
    page = "Receiving & inventory";
  }

  render();
};

render();
