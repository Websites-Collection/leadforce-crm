# 02_COMPLIANCE.md — Legal, SEC, FINRA & CAN-SPAM Directives

1. **No Inferred Intent:** Never infer an individual educator's personal retirement intent from a general district workshop, board notice, or policy update.
2. **Verified Sources Only:** Every signal and outreach message must cite a direct `https://` source URL and verified publication date.
3. **Email Hygiene:** Only `safe_to_send == 'yes'` (Clearout) and `mx_ok == true` contacts may enter `qualified` status. Catch-all and unknown addresses are held for manual review.
4. **Suppression & Opt-Out:** Every outbound email includes a physical address and opt-out mechanism. Any opt-out, unsubscribe, or hard bounce (`5.x.x`) is immediately written to `suppression` and halts all pending `outreach` rows.
5. **Infrastructure Separation:** Never send cold outreach via Resend. Use dedicated, warmed outreach domains with SPF, DKIM, and DMARC aligned.
