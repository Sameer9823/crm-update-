@echo off
set PGPASSWORD=postgres
"C:\Program Files\PostgreSQL\16\bin\psql.exe" -h localhost -p 5432 -U postgres -d scratch_m0_fixup_2 -c "SELECT count(*) FROM \"Product\";"
pause