@echo off
set PGPASSWORD=postgres
"C:\Program Files\PostgreSQL\16\bin\psql.exe" -h localhost -p 5432 -U postgres -d scratch_test_collision2 -f D:\kawmanexact-crm-redesign-final\kawmanexact-crm\insert_dupes.sql
pause