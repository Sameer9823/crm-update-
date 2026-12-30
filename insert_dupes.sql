-- Insert test organization
INSERT INTO "Organization" (id, name, slug, address, phone, email, gstin, "isActive", createdAt, updatedAt)
VALUES ('org-test-1', 'Test Org', 'test-org', 'Test Address', '9999999999', 'test@test.com', '27AAAAA0000A1Z5', true, NOW(), NOW());

-- Insert duplicate products (same name, grade, variant ignoring case and extra spaces)
INSERT INTO "Product" (id, "organizationId", name, sku, category, grade, variant, unit, "defaultUnitPrice", "unitCost", "unitPrice", description, "isActive", "duplicateKey", createdAt, updatedAt)
VALUES 
('prod-1', 'org-test-1', 'AlphaExAct™ 75%', 'SKU-001', 'Nutraceutical', 'Food Grade', '75%', 'kg', 150, 100, 180, 'Test product 1', true, 'alphaexact™ 75%|food grade|75%', NOW(), NOW()),
('prod-2', 'org-test-1', '  AlphaExAct™   75%  ', 'SKU-002', 'Nutraceutical', '  Food Grade  ', '  75%  ', 'kg', 150, 100, 180, 'Test product 2', true, 'alphaexact™ 75%|food grade|75%', NOW(), NOW()),
('prod-3', 'org-test-1', 'VitExAct™ B12 1%', 'SKU-003', 'Nutraceutical', 'Pharma Grade', '1%', 'kg', 250, 180, 300, 'Test product 3', true, 'vitexact™ b12 1%|pharma grade|1%', NOW(), NOW()),
('prod-4', 'org-test-1', 'vitexact™ b12 1%', 'SKU-004', 'Nutraceutical', 'Pharma Grade', '1%', 'kg', 250, 180, 300, 'Test product 4', true, 'vitexact™ b12 1%|pharma grade|1%', NOW(), NOW());

-- Also insert a product with NULL grade and variant to test NULL handling
INSERT INTO "Product" (id, "organizationId", name, sku, category, grade, variant, unit, "defaultUnitPrice", "unitCost", "unitPrice", description, "isActive", "duplicateKey", createdAt, updatedAt)
VALUES 
('prod-5', 'org-test-1', 'Test Product', 'SKU-005', 'Test', NULL, NULL, 'kg', 100, 50, 120, 'Test product 5', true, 'test product||', NOW(), NOW()),
('prod-6', 'org-test-1', '  Test Product  ', 'SKU-006', 'Test', NULL, NULL, 'kg', 100, 50, 120, 'Test product 6', true, 'test product||', NOW(), NOW());