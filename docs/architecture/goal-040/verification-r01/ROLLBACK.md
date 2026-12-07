# Rollback

1. Keep Server/Worker image `twenty-dev/crm129:e811f30444c…` (this task did not rebuild it).
2. Re-apply previous quotation front-component checksums with `yarn twenty -r dev-crm129 apply --no-delete` from the prior tip if UI rollback is required.
3. Rebuild prior renderer dist from the previous commit if host scroll serialization must be reverted.
4. Preview: stop only the CRM Vite on `127.0.0.1:3001`; do not touch `127.0.0.2:3001` Stimulsoft.
