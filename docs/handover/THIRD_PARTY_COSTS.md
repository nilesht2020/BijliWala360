# Recurring third-party costs

Every external service the platform depends on, what it is used for and how it is billed. Prices
change often, so fill in the **Plan and monthly cost** column from the provider's current price
page and the client's own accounts at handover. No license fees are payable to the developer: all
libraries are open source (MIT, Apache 2.0 or similar) and the source code belongs to the client.

| Service | Used for | Billing basis | Required? | Plan and monthly cost | Account owner |
| --- | --- | --- | --- | --- | --- |
| Hosting for web/API (currently Hostinger Node.js hosting) | Runs `server.js` | Monthly or yearly plan | Yes | | |
| Hosting for the worker and ClamAV (VPS or container service) | Background jobs, upload scanning | Monthly per instance | Yes, for production mode | | |
| MongoDB Atlas | Database and file storage (GridFS) | Cluster tier per hour plus storage and backup; shared tiers have no backups | Yes (M10 or above recommended for backups) | | |
| Managed Redis (e.g. Redis Cloud, Upstash) | Queues, rate limits, caches | Plan by memory or requests | Yes, for production mode | | |
| Razorpay | Online payments and refunds | Per-transaction fee (percentage) plus GST; no monthly fee on the standard plan | Yes | | |
| SMS gateway (DLT) | Sign-in codes and alerts | Per SMS (prepaid credits) | Yes | | |
| DLT registration (telecom operator portal) | Registering entity, header and templates | One-time plus renewal, per operator | Yes | | |
| Meta WhatsApp Business (Cloud API) | WhatsApp notifications | Per conversation or message, by category (utility, authentication, marketing) | Optional (falls back to SMS) | | |
| Email (SMTP service) | Staff invites, password links, receipts | Per email or monthly plan | Yes | | |
| Domain name | Public site address | Yearly | Yes | | |
| TLS certificate | HTTPS | Usually free with the host (Let's Encrypt) | Yes | | |
| Object storage (S3-compatible) | Only if `STORAGE_DRIVER=s3` is chosen instead of GridFS | Per GB stored and transferred | No (GridFS used now) | | |
| Uptime monitoring | Alerts when `/health/ready` fails | Free tiers available | Recommended | | |
| Google Workspace / Microsoft 365 (grievance and support mailboxes) | Contact addresses | Per user per month | Recommended | | |

Not used, so no cost: maps APIs (locations are stored as coordinates), analytics SDKs, paid UI
libraries, error-tracking SaaS (logs are JSON on the host).
