-- Optional operator-reported non-code work to include on the weekly Fractal card.
alter table contribution_records
  add column if not exists non_code_work text;
