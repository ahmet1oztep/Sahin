# Decision support / Yönetim karar desteği
Pure backend functions; not connected to a running database. UI postponed.
- priceAndMargin: gross selling price minus VAT compared with net acquisition cost; missing input returns unknown. Not net business profit.
- wasteReport: expiry, damage, other; missing cost separately counted.
- reorderAdvice: demand, stock, open orders, lead/review days, safety stock; conservative shelf-life cap. Advisory only.
- supplierReport: lead time, promised vs received, shelf life, coverage. One supplier per call.
- promotionComparison: observed sales-rate difference, not causal uplift; comparable days still require price/calendar controls.
- seasonalSignal: same calendar windows over two earlier years; repeated slowdown is a signal, not causal proof. Missing history never filled with zero.
- stockDiscrepancy and priceHistory: recorded vs counted stock and dated selling prices.
- Storage: management-schema.sql extends existing local schema with observation, price, cost, supplier, waste and count records. No migration applied remotely.
- UI should surface one actionable sentence per finding, optional details, no automatic orders or price changes. TR/DE wording will be developed in UI stage.
