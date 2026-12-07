# T04 base-price runtime gate

- HEAD: `c444cb990a5fbfd1290508ef957d8de599e9ccae`
- Image: `twenty-dev/crm129:c444cb990a5fbfd1290508ef957d8de599e9ccae sha256:d334c79f49342504a23f31a2390e5ab7cdb780394a46ecf7bd8876e459ff2a26`
- Finished: 2026-12-07T15:54:06.938Z
- PASS: 14 / FAIL: 0

- **T04-01**: PASS — `{"id":"70a8052a-ce0c-4491-a190-4d9114d47555","gql":{"id":"70a8052a-ce0c-4491-a190-4d9114d47555","name":"T04-1796658537257-PRODUCT","kind":"PRODUCT","basePriceExact":"17500.000000","basePriceCurrencyCode":"IRR"},"db":"70a`
- **T04-02**: PASS — `{"id":"f1d61d8f-80bf-4847-80d1-bb36d77dbf6b","db":"f1d61d8f-80bf-4847-80d1-bb36d77dbf6b|T04-1796658537257-SERVICE|SERVICE|250000.500000|IRR","errors":""}`
- **T04-03**: PASS — `{"gql":{"id":"70a8052a-ce0c-4491-a190-4d9114d47555","name":"T04-1796658537257-PRODUCT","kind":"PRODUCT","basePriceExact":"18000.250000","basePriceCurrencyCode":"IRR"},"db":"70a8052a-ce0c-4491-a190-4d9114d47555|T04-179665`
- **T04-04**: PASS — `{"reloaded":{"id":"70a8052a-ce0c-4491-a190-4d9114d47555","name":"T04-1796658537257-PRODUCT","kind":"PRODUCT","basePriceExact":"18000.250000","basePriceCurrencyCode":"IRR"},"db":"70a8052a-ce0c-4491-a190-4d9114d47555|T04-1`
- **T04-05**: PASS — `{"id":"cccd4866-8d83-45e2-85b7-bcbfde7def96","db":"cccd4866-8d83-45e2-85b7-bcbfde7def96|T04-1796658537257-ZERO|PRODUCT|0.000000|IRR","gql":{"id":"cccd4866-8d83-45e2-85b7-bcbfde7def96","name":"T04-1796658537257-ZERO","kin`
- **T04-06**: PASS — `{"id":"c672da2c-88ef-448d-aa47-f370c6560566","db":"c672da2c-88ef-448d-aa47-f370c6560566|T04-1796658537257-MISSING|PRODUCT|<NULL>|IRR","gql":{"id":"c672da2c-88ef-448d-aa47-f370c6560566","name":"T04-1796658537257-MISSING",`
- **T04-07**: PASS — `{"errors":"BASE_PRICE_NEGATIVE","row":null}`
- **T04-08**: PASS — `{"errors":"BASE_PRICE_INVALID","row":null}`
- **T04-09**: PASS — `{"unknown":"BASE_PRICE_CURRENCY_INVALID","inactive":"BASE_PRICE_CURRENCY_INVALID","irr":{"id":"315a64f0-2f8a-456e-9038-2a5f3ae975c3","db":"315a64f0-2f8a-456e-9038-2a5f3ae975c3|T04-1796658537257-IRR-OK|PRODUCT|11.000000|I`
- **T04-10**: PASS — `{"showsIrrAmount":true,"hasBaseLabel":true,"hasCurrencyLabel":true,"foreignCurrency":"NOT_RUN_NO_ACTIVE_FOREIGN_FIXTURE","recordUrl":"/object/catalogItem/70a8052a-ce0c-4491-a190-4d9114d47555","evidence":"t04-catalog-reco`
- **T04-11**: PASS — `{"nativeErrors":"Entity performing the request does not have permission","nativeRow":null,"appOnly":{"status":201,"body":"{\"success\":false,\"code\":\"INVALID_INPUT\",\"message\":\"درخواست نامعتبر است.\"}"}}`
- **T04-12**: PASS — `{"priceBefore":{"price":381,"priceList":2},"priceAfter":{"price":381,"priceList":2}}`
- **T04-13**: PASS — `{"sealQuotationId":"f06aab96-f5ed-4948-988b-03b96b7be316","sealBefore":"8fec41e4-c332-4eb5-a8a3-d0e31450ba6f|3133179c7cad62b00b473458a3430a49d37acc5f40b135a8aaff1d103d4d94b1|2543|155320.000000","sealAfter":"8fec41e4-c332`
- **T04-14**: PASS — `{"hasBasePriceLabel":true,"hasCurrencyLabel":true,"hasProduct":true,"nativeRecordShow":true,"evidence":"t04-catalog-record.png"}`

## Issuer column (refreshed server)
- PASS: list API returns mapped issuerLabel (sample count 5).

## R01 scrollbar drag residual
- FAIL under automation: options 100→100, scrollTop 0→0.
- No wheel/load-more used. Owner finger-drag remains authority.
