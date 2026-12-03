-- Dokument-Einträge dürfen nur auf Dateien im eigenen Ordner zeigen.
-- Sonst könnte jemand einen Eintrag auf die Datei einer anderen Person anlegen
-- und sie über die Lese-Regel „Kunden- bzw. Vertragsmitglieder“ öffnen.
drop policy if exists "customer_documents insert" on public.customer_documents;
create policy "customer_documents insert" on public.customer_documents for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and (storage.foldername(file_path))[1] = auth.uid()::text
    and public.can_edit_customer(customer_id)
  );

drop policy if exists "contract_documents insert" on public.contract_documents;
create policy "contract_documents insert" on public.contract_documents for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and (storage.foldername(file_path))[1] = auth.uid()::text
    and public.can_see_entry(entry_id)
  );
