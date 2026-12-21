---
name: pdf_export
description: Generate PDF documents (invoices, receipts, quotations and other printable records) from a Twig template using mPDF, expose them through an authenticated endpoint, and open or download them from the frontend.
category: reporting
tags: [pdf, export, invoice, print, mpdf, twig]
---

# PDF Export Skill

The `pdf-export` module has been installed into this project. It provides a
template registry, an mPDF renderer, a controller, and a frontend client. You do
**not** need to write PDF plumbing: you write one small provider class per
document type and one Twig template per layout.

## What was installed

Backend (`backend/src/`):

- `Service/PdfTemplate/TemplatesPdf.php` — loads a template by name, renders it
  with Twig and returns raw PDF bytes.
- `Service/PdfTemplate/TemplateLoader.php` — reads
  `Service/PdfTemplate/Templates/<name>/config.json`, validates it, and hydrates
  the declared input models (including from the `samples` block).
- `Service/PdfTemplate/Model/*` — `CompanyModel`, `InvoiceModel`,
  `InvoiceItemModel`, `TaxModel`.
- `Service/PdfTemplate/Templates/invoice/` — `config.json` + `template.html.twig`.
- `Service/PdfTemplate/PdfProviderInterface.php` — the contract you implement.
- `Service/PdfTemplate/PdfProviderLocator.php` — finds the provider for a
  template name (providers are tagged `app.pdf_provider`).
- `Controller/PdfController.php` — the HTTP endpoints.

Config (`backend/config/`):

- `config/packages/twig.yaml` — enables Twig. Only created when the file did not
  already exist.

Frontend (`frontend/src/`):

- `api/pdfClient.ts` — `listTemplates()` and `openPdf(template, id)`.

Composer packages: `mpdf/mpdf`, `symfony/twig-bundle`. The `TwigBundle` was
registered in `backend/config/bundles.php`.

Providers are discovered automatically: `PdfProviderInterface` carries
`#[AutoconfigureTag('app.pdf_provider')]`, and the template sets
`autoconfigure: true`, so a new provider needs no `services.yaml` entry.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/pdf/templates` | Lists the templates that have a provider. |
| `GET` | `/api/pdf/{template}/{id}` | Renders one document as `application/pdf`. |

Both require authentication and the `pdf_export.view` permission. The controller
declares it with `#[IsGranted('pdf_export.view')]` on both actions: that is the
only form `App\Service\PermissionRegistry` discovers when it scans controllers,
so a new permission must be declared this way and then synced with
`php bin/console app:permissions:sync`.

## Wiring a new document type

A document type needs three things: a template, a provider, and a download
control in the UI.

### 1. Add the template

Create `backend/src/Service/PdfTemplate/Templates/<name>/` with:

`config.json`

```json
{
  "name": "invoice",
  "dir": "invoice",
  "description": "Standard sales invoice",
  "twig": { "strict_variables": false },
  "mpdf": { "format": "A4", "orientation": "P", "margin_left": 12, "margin_right": 12 },
  "inputs": [
    { "name": "invoice", "class": "App\\Service\\PdfTemplate\\Model\\InvoiceModel" }
  ],
  "samples": {
    "invoice": { "invNo": "INV-0001", "date": "2026-01-01", "customerName": "Sample", "items": [], "taxes": [], "total": 0 }
  }
}
```

`template.html.twig` — normal Twig HTML. Keep the CSS inline, mPDF ignores
external stylesheets. Use `dejavusans` (the default) for non-ASCII text.

Rules:

- `name` must match the directory name.
- `inputs` names must match the parameter names of the matching provider's
  `buildInputs()`. Mismatched names throw `Missing sample value ...` when the
  sample endpoint is exercised.
- Every value the template reads must be a property of the declared model, or
  `strict_variables` must be `false`. Prefer declaring the model properly.

### 2. Add the provider

Create a class implementing
`App\Service\PdfTemplate\PdfProviderInterface` under
`backend/src/Service/PdfTemplate/Providers/`. It needs no registration: the
interface is tagged for autoconfiguration.

```php
namespace App\Service\PdfTemplate\Providers;

use App\Entity\Customer;
use App\Entity\Product;
use App\Entity\Sale;
use App\Entity\SaleItem;
use App\Service\PdfTemplate\Model\CompanyModel;
use App\Service\PdfTemplate\Model\InvoiceItemModel;
use App\Service\PdfTemplate\Model\InvoiceModel;
use App\Service\PdfTemplate\PdfProviderInterface;
use Doctrine\ORM\EntityManagerInterface;

final class SaleInvoiceProvider implements PdfProviderInterface
{
    public function __construct(private readonly EntityManagerInterface $entityManager) {}

    public function template(): string
    {
        return 'invoice';
    }

    public function supports(int|string $id): bool
    {
        return $this->entityManager->getRepository(Sale::class)->find($id) !== null;
    }

    /** @return array<string, mixed> */
    public function buildInputs(int|string $id): array
    {
        $sale = $this->entityManager->getRepository(Sale::class)->find($id);
        if ($sale === null) {
            throw new \RuntimeException("Sale {$id} not found.");
        }

        $customer = $sale->customerId !== null
            ? $this->entityManager->getRepository(Customer::class)->find((int) $sale->customerId)
            : null;

        $saleItems = $this->entityManager
            ->getRepository(SaleItem::class)
            ->findBy(['saleId' => (int) $sale->id]);

        // Resolve product labels in one query instead of one lookup per line.
        $productIds = array_values(array_unique(array_filter(
            array_map(static fn (SaleItem $item) => (int) $item->productId, $saleItems),
            static fn (int $productId) => $productId > 0,
        )));

        $products = [];
        if ($productIds !== []) {
            foreach ($this->entityManager->getRepository(Product::class)->findBy(['id' => $productIds]) as $product) {
                $products[(int) $product->id] = $product;
            }
        }

        $items = array_map(
            static function (SaleItem $item) use ($products) {
                $product = $products[(int) $item->productId] ?? null;
                $label = trim((string) ($product?->name ?? ''));
                if ($label === '') {
                    $label = trim((string) ($product?->sku ?? ''));
                }
                if ($label === '') {
                    $label = '#' . $item->productId;
                }

                return new InvoiceItemModel(
                    name: $label,
                    quantity: (int) $item->quantity,
                    unitPrice: (float) $item->unitPrice,
                    total: round((float) $item->quantity * (float) $item->unitPrice, 2),
                );
            },
            $saleItems,
        );

        return ['invoice' => new InvoiceModel(
            invNo: 'INV-' . str_pad((string) $sale->id, 6, '0', STR_PAD_LEFT),
            date: (string) $sale->saleDate,
            company: new CompanyModel(
                name: 'My Company',
                address: '—',
                phone: '—',
                email: '—',
                taxNumber: '—',
            ),
            customerName: $customer?->name ?? '',
            customerPhone: $customer?->phone ?? '',
            customerEmail: $customer?->email ?? '',
            items: $items,
            taxes: [],
            total: round((float) $sale->totalAmount, 2),
        )];
    }
}
```

Important:

- `template()` must match a directory under `Templates/`.
- `buildInputs()` keys must match the `inputs` names in `config.json`.
- Read entities through `EntityManagerInterface`; do not inject the controller.
- **Never pass a foreign-key id into a display field.** `InvoiceItemModel::name`,
  `InvoiceModel::customerName`, and every other model string are rendered
  verbatim by the template, so an id shows up in the PDF as a bare number.
  Resolve each `*Id` through its repository (`Product`, `Customer`, …) and use
  the entity's human-readable field: `name`, else `sku`, else `'#' . $id` so a
  deleted record still renders something meaningful. Batch the lookups
  (`findBy(['id' => $ids])`) instead of querying once per line item.
- The Twig template renders whatever the provider supplies: a name showing up as
  a number is a **provider** bug, not a template bug. Do not "fix" it in Twig.
- Do not modify `SaleController` or any other existing controller. The module
  owns `/api/pdf/*`; if an existing controller already has an invoice action,
  leave it alone — the module route is the general one.

### 3. Add the frontend control

`frontend/src/api/pdfClient.ts` is already installed:

```ts
import pdfClient from '@/api/pdfClient';

pdfClient.openPdf('invoice', sale.id);
```

Add a button wherever the record is shown. With the shared resource UI, add a row
action to the resource's `actions` array (via `sync_schema`, e.g.
`updateResource`). Row actions are declarative: they use `label` for the static
button text and `handler` for the JavaScript that runs.

```javascript
// Passed to sync_schema (updateResource) - NOT hand-written into the .ts file.
{
  label: "Download Invoice",
  handler: "await api.openPdf('/pdf/invoice/' + encodeURIComponent(String(data.id)));"
}
```

Inside a `handler`, the injected helpers are `data`/`record`, `api`,
`message`, `modal`, `refresh`, `openForm`, `close`, and `values`. Use
`api.openPdf(url)` — it attaches the bearer token and opens the blob in a new
tab.

Do not use `title`, `icon`, or `onClick` on a row action: those keys are ignored
and the button will never appear. Do not write `labelExpression: "Download"`
either — an expression must return a string, so constant text belongs in
`label`.

If the page is a custom view, use the same call inside an `<Button>`.

`openPdf` fetches the endpoint with the auth token (the shared axios instance
adds it) and opens the blob in a new tab, so the browser's PDF viewer handles
printing and downloading. Do not build a `window.open` URL by hand: a plain URL
will not carry the bearer token and returns 401.

## Verifying

1. `cd backend && php bin/console debug:router` — the two `/api/pdf` routes must
   appear. If they do not, the controller was not copied or the bundle was not
   registered.
2. `GET /api/pdf/templates` — should list `invoice` once
   `SaleInvoiceProvider` exists.
3. `GET /api/pdf/invoice/1` — should return a PDF, not JSON and not a 500.
   A 500 with "template not found" means the `template()` name does not match a
   directory. A 500 with a Twig "variable does not exist" error means
   `strict_variables` is on and the template reads an undeclared property.
4. `php bin/console cache:clear` after adding a provider or a bundle — Symfony
   caches the service container and new providers are invisible until it clears.

## Permissions

The controller declares `#[IsGranted('pdf_export.view')]` on both actions. If
roles are managed in this project, grant the permission to the role that should
be able to download documents:

```bash
cd backend && php bin/console app:permissions:sync
php bin/console app:role:manage grant ROLE_MANAGER pdf_export.view
```

`App\Service\PermissionRegistry` only discovers permission names written as
`#[IsGranted('name.with.dot')]` attributes (or generated by a
`ResourceController`); `$this->denyAccessUnlessGranted('a.b')` inside a method
body is **not** scanned, so a permission declared that way never reaches the
database and only `ROLE_ADMIN` (which bypasses checks) can use the endpoint.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| 401 on the PDF URL | Opened the endpoint without the auth header | Use `pdfClient.openPdf`, not `window.open` |
| 404 on `/api/pdf/...` | Controller not in `backend/src/Controller`, or route cache stale | Check the file exists; run `cache:clear` |
| `Class "Mpdf\Mpdf" not found` | Composer packages missing | `cd backend && composer require mpdf/mpdf` |
| `Unable to find template "template.html.twig"` | Template directory missing the file | Add `template.html.twig` next to `config.json` |
| `Declaration of ...::render(...) must be compatible with AbstractController::render(...)` | A controller method overrides an `AbstractController` method with a different signature | Rename the method (`show`, `download`, ...); never redefine `render`, `json`, `redirect*`, `forward`, `getUser`, `isGranted` |
| Garbled characters | Non-ASCII text with the default font | The default `dejavusans` is safe; custom fonts need `fontDir` in `mpdf` config |
| Blank PDF | mPDF ignores external CSS | Move styles into a `<style>` block in the Twig template |
| PDF shows a bare number (e.g. `1`) where an item or customer name belongs | The provider passed a foreign-key id into a display field (`InvoiceItemModel::name`, `InvoiceModel::customerName`, …) | Resolve the referenced entity (`Product`, `Customer`) and pass its `name`; see "Never pass a foreign-key id into a display field" |
