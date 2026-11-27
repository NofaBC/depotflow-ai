# DepotFlow AI™
### Warehouse & Cold-Storage Operations Prototype
**Developed by NOFA Business Consulting / NOFA AI Factory™**

DepotFlow AI demonstrates how warehouses, freezer facilities, and distribution centers can coordinate inventory, distributor orders, pickup appointments, and shipping documents.

The prototype includes Judy, a guided operational assistant.

> **Prototype only:** Uses fictional sample data and browser-local storage. It is not ready for live warehouse operations.

## Features

### Order Management
- Create orders for distributors and their assigned routes.
- Select products and enter case quantities.
- Check available inventory before accepting an order.
- Review the proposed pickup appointment before confirming.
- Generate a unique order number.
- Reserve inventory for accepted orders.

### Pickup Scheduling
- Monday–Friday operating hours: **4:00 a.m.–3:00 p.m. Maryland local time**.
- One driver and one order per **20-minute appointment**.
- Appointment includes case verification, loading, and BOL signing.
- Last appointment starts at **2:40 p.m.**
- Maximum of **33 appointments per day**, before breaks or disruptions.
- Orders require **two weekdays’ notice at the same clock time**.
- Earlier submissions retain scheduling priority.
- Occupied appointments produce a proposed later available slot.
- Dispatch can record delays and update affected appointments.
- Delays extending beyond closing require manual resolution.

Examples of submission deadlines:

| Requested Pickup | Submission Deadline |
|---|---|
| Monday, 7:00 a.m. | Previous Thursday, 7:00 a.m. |
| Tuesday, 7:00 a.m. | Previous Friday, 7:00 a.m. |

Holidays and staff breaks are not configured in this prototype.

### Receiving & Inventory
- Receive cases using barcode entry.
- Track item numbers, descriptions, freezer locations, and pieces per case.
- Show on-hand, reserved, and available quantities.
- Record receiving and picking activity in a local audit history.
- Keep staged cases in warehouse inventory until final release.

### Picking & Pallet Labels
- Open a distributor’s order and scan cases against its picking list.
- Reject unknown barcodes, incorrect products, and excess quantities.
- Track ordered, picked, and remaining cases.
- Require staff confirmation before marking an order ready.
- Print a pallet label containing the order and route details.

### Driver Coordination
- Preview a driver’s orders and pickup status.
- Submit orders through the driver view.
- Record arrival using **“I’m here.”**
- Display the assigned door or gate.
- Access completed BOLs.

### Distributor Directory
- Add and edit distributor profiles.
- Store names, route numbers, and email addresses.
- Activate or deactivate profiles.
- Delete unused profiles.
- Preserve historical order details when a profile changes.
- Prevent deletion of distributors with order history.

### Bill of Lading
- Display ordered and actual picked quantities.
- Record quantity discrepancies.
- Require a supervisor’s typed signature for discrepancies.
- Capture a driver’s typed signature and loading confirmation.
- Finalize the BOL and deduct released cases from inventory.
- Print or save the BOL as a PDF using the browser’s print dialog.

Typed signatures and BOL formatting are demonstrations. Production documents and signature handling must be validated before use.

### Weekly Reports
- Filter completed pickups by week and distributor.
- Show route numbers, item numbers, case quantities, and BOL references.
- Calculate total pieces using the pieces-per-case value saved with each BOL.
- Export CSV reports.
- Print reports or save them as PDFs.

Reports use **actual released quantities**, not requested order quantities.

### Demand Planning
- Demonstrate replenishment scenarios using fictional weekly demand baselines.
- Adjust seasonal and weather-related assumptions.
- Compare estimated demand with available inventory.

This is a sample calculation—not a trained forecasting model, live weather integration, or statistical demand prediction.

### Alerts & Exceptions
- Preview Slack-style notifications for order activity and delays.
- Record acknowledgment of demo notifications.
- Record missed pickups and proposed fees for review.
- Waive proposed fees.

**No Slack messages are sent and no money is collected.**

### Judy Assistant
Judy uses deterministic topic matching and current prototype records.

Example questions:

- “Is DF-1001 ready?”
- “Route 878 pickup status”
- “What needs picking next?”
- “Show inventory”
- “Place an order”
- “Weekly summary 2026-12-01”
- “Show my BOL”
- “I’m here”

Judy can open review forms for supported actions. She does not independently confirm readiness, release inventory, or charge fees.

**No live language model, voice service, or API key is used.**

## Repository Files

| File | Purpose |
|---|---|
| `index.html` | Application shell and script loading |
| `style.css` | Dashboard, responsive layout, print styles, and Judy panel |
| `app.js` | Operational workflows, reports, and local data storage |
| `judy.js` | Guided Judy assistant |
| `README.md` | Project documentation |

Keep these files together at the repository root.

Load scripts in this order:

```html
<script src="app.js"></script>
<script src="judy.js"></script>
```

## Running Locally

No package installation or build step is required.

Serve the repository with a static HTTP server. For example, with Python installed:

```bash
python -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

Use an HTTP server instead of relying on `file://` behavior.

## Deployment

This is a buildless static website suitable for Vercel or another static host.

For a repository with the application files at its root:

- Use a static/Other framework configuration.
- No install command is needed.
- No build command is needed.
- Publish the directory containing `index.html`.
- No environment variables or API keys are required for this prototype.

Deploying the site does not create a shared database or enable live integrations.

## Demo Data

The prototype uses a fictional **North Harbor** facility and sample distributor profiles.

The operating-day example is **December 1, 2026**.

The order form uses an editable demo submission clock. Production timestamps must come from the server and must not be editable by drivers.

### Sample Barcodes

| Barcode | Item | Description | Pieces per Case |
|---|---|---|---:|
| `101001` | `BA101` | Butter croissants | 12 |
| `101002` | `BA102` | Blueberry muffins | 24 |
| `101003` | `BA103` | Chocolate pastries | 12 |
| `101004` | `BA104` | Cinnamon rolls | 18 |

Each submitted scan counts as **one case**.

Keyboard-mode USB or Bluetooth scanners can enter barcode values into the scan fields. Camera scanning is not implemented.

A product barcode identifies a product type. It does not necessarily uniquely identify a physical case, so unique-case duplicate detection is not provided.

## Suggested Demonstration

1. Open **Overview**.
2. Open order **DF-1001**.
3. Select **Verify & sign BOL**.
4. Enter a demonstration driver signature and confirm loading.
5. Finalize the BOL.
6. Open **Weekly reports**.

The sample order contains:

- 12 cases of croissants × 12 pieces = 144 pieces.
- 8 cases of muffins × 24 pieces = 192 pieces.
- **Total: 20 cases and 336 pieces.**

Additional demonstrations:

- Open DF-1002 and scan `101001` to increase its picked quantity.
- Scan an incorrect product to demonstrate validation.
- Receive a case through **Receiving & inventory**.
- Create an order competing for an occupied appointment.
- Report a 20-minute delay and inspect notification previews.
- Switch to Driver view and record arrival.
- Open Judy and ask for pickup status or inventory.

## Data Storage & Backup

Data is saved in browser `localStorage` under:

```text
depotflow-v1
```

Important limitations:

- Data is not shared across users, browsers, or devices.
- Clearing browser storage removes saved demo changes.
- Private-browsing storage may be temporary.
- Browser storage can be edited by the person using the device.
- The audit history is not tamper-resistant.

Use **Connections → Export backup** to download a JSON backup.

Use **Restore backup** to replace local data with a compatible backup.

Use **Reset demo** to restore the original sample data.

Do not enter sensitive customer or operational information into the prototype.

## Roles & Production Access Requirements

The role selector demonstrates different views. It does **not** enforce security.

Production should provide individual logins and server-enforced permissions:

| Role | Intended Access |
|---|---|
| Driver/distributor | Own orders, appointments, notifications, BOLs, and reports |
| Warehouse staff | Assigned receiving, scanning, picking, and loading tasks |
| Dispatch | Scheduling, arrivals, doors, and delay coordination |
| Supervisor | Discrepancies, operational exceptions, and fee reviews |
| Market manager | Authorized company inventory, distributors, and reports |
| Facility administrator | Facility settings, user accounts, and permissions |

Judy and all API endpoints must enforce the same permissions. Hiding menus is not sufficient.

## Planned Production Integrations

The application is intended to operate independently while exchanging authorized data through APIs.

Potential integrations include:

- Product catalogs and barcode mappings.
- Distributor and route directories.
- Incoming shipments.
- Order intake.
- Inventory and fulfillment updates.
- BOL references and reporting.
- Slack notifications.
- Live AI assistance and optional voice.

Each integration must define the authoritative system for each record, secure credentials, duplicate prevention, retries, and transfer logging.

The prototype’s API examples are illustrative payloads only. There are no working external endpoints.

## Production Work Still Required

Before operational use:

- Individual authentication and company/role isolation.
- Shared server database and transactional stock reservations.
- Reliable concurrency handling for scheduling and inventory.
- Secure, auditable receiving and release records.
- Validated BOL format, signature handling, and document retention.
- Real notification delivery and acknowledgment tracking.
- Holiday calendars, breaks, cancellations, and rescheduling rules.
- Proper staged-stock return and inventory adjustment workflows.
- Live API integration and credential management.
- Device and scanner compatibility testing.
- Trained forecasting with appropriate historical data.
- Agreed no-show policies and separate billing arrangements.
- Backup, recovery, monitoring, and operational testing.

## Ownership

DepotFlow AI™ is a NOFA Business Consulting / NOFA AI Factory™ prototype.

The product name is a working name; trademark availability has not been established.

No open-source license is granted by this README.

## Contact

- NOFA AI Factory: https://nofaaifactory.com
- NOFA Business Consulting: https://nofabusinessconsulting.com
- Support: supportdesk@nofabusinessconsulting.com
