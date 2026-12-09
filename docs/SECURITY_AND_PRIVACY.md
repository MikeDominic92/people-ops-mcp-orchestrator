# Security and Privacy

The security contract lives in [../SECURITY.md](../SECURITY.md) and the synthetic data sources in [../DATA_PROVENANCE.md](../DATA_PROVENANCE.md).

* Synthetic data only, from seed 20261207, with RFC 2606 `.invalid` and `.example` domains.
* No autonomous sends or production writes. Every human decision writes a SHA-256 hash-chained receipt, verifiable in the browser (Receipt Ledger) and on the backend (`GET /api/receipts/verify`).
* `scripts/check_confidentiality.py` blocks non-RFC 2606 emails, secret patterns, private terms, hidden personal URLs, and attribution footers.
