# معماری نهایی دسترسی بومی و برنامه اجرایی پنج‌تسکی

**FINAL STATUS: `STOP_FOR_ARCHITECT_NATIVE_ACCESS_FINAL_PLAN_REVIEW`**

| مورد | مقدار |
|---|---|
| Repository | `mrnikiemami-code/crm-platform` |
| Branch | `feat/crm129-g040-fast-dev` |
| Baseline | `ab4e7467720e459ef4b8f2714603b79463d549f9` |
| نوع کار | ممیزی خواندنی سورس، چند کوئری فقط-خواندنی روی دیتابیس Dev، و طراحی اجرایی. هیچ تغییری در سورس، دیتابیس، Build یا Quotation داده نشد. |
| مسیرها | نسبت به `packages/twenty-server/src/` (سرور) و `packages/twenty-front/src/modules/` (فرانت)، مگر صریحاً ذکر شود. |

**برچسب شواهد:**
- **[قطعی]** در سورس یا دیتابیس دیده شده است.
- **[فرضیه]** نتیجه منطقی است و اجرا نشده.
- **[نیازمند تست]** در یکی از تسک‌ها باید آزموده شود.
- **[تخمین]** برآورد زمان یا حجم است.

---

## ۰. خلاصه تصمیم

یک معماری واحد: **«سیاست دسترسی رکورد» به‌صورت یک ستون روی `objectPermission` بومی**، کامپایل‌شده به SQL در همان اسلات `buildRowAccessPolicy`، با **یک موتور مسیر رابطه‌ای** برای دسترسی شخصی، گروهی و ارثی.

چهار یافته جدید این ممیزی برآورد قبلی را پایین آورد:

1. **[قطعی]** `ObjectPermissionEntity` یک `SyncableEntity` بومی است و همه زیرساخت لازم را دارد:
   - Mutation `upsertObjectPermissions` (`engine/metadata-modules/role/role.resolver.ts:217`)
   - ابزار AI (`engine/metadata-modules/role/tools/upsert-object-permissions.tool.ts`)
   - مبدل Manifest اپ (`engine/core-modules/application/application-manifest/converters/from-flat-object-permission-to-object-permission-manifest.util.ts`)
   - Validator (`engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/services/flat-object-permission-validator.service.ts:17,120`)
   - کش نقش (`engine/metadata-modules/role/services/workspace-roles-permissions-cache.service.ts:118-233`)
   - Draft و ذخیره در فرانت (`settings/roles/role/hooks/useSaveDraftRoleToDB.ts`)

   افزودن یک ستون `jsonb` کل چرخه عمر بومی را می‌دهد: حذف نقش، نصب، حذف و ارتقای اپ، کش چند Instance و UI. **ذخیره‌ساز Declaration در EPI دیگر لازم نیست.**
2. **[قطعی]** متادیتای بومی AGPL ارث‌بری اشیای سیستمی را از قبل تعریف کرده است: `objectMetadata.readability = 'INHERITED'` به‌همراه `readabilityParentFieldUniversalIdentifiers` (`engine/metadata-modules/object-metadata/object-metadata.entity.ts:170,177`). در دیتابیس Dev:

   | شیء | فیلد والد | نوع رابطه | والد |
   |---|---|---|---|
   | `attachment` | `targetNote` | MORPH | `note` |
   | `note` | `noteTargets` | ONE_TO_MANY (معکوس) | `noteTarget` |
   | `noteTarget` | `targetPerson` | MORPH | `person` و سایر هدف‌ها |
   | `task` | `taskTargets` | ONE_TO_MANY | `taskTarget` |
   | `taskTarget` | — | MORPH | — |
   | `timelineActivity` | — | MORPH | — |
   | `calendarEventTarget` | — | MANY_TO_ONE | `calendarEvent` |
   | `messageThreadTarget` | — | MANY_TO_ONE | `messageThread` |

   گراف بدون چرخه است و هر سه حالت مستقیم، معکوس و MORPH را دارد. موتور ما همین متادیتا را مصرف می‌کند (بخش ۵.۴). **کد** Enterprise که این گراف را تفسیر می‌کند (`engine/core-modules/record-share/utils/resolve-inherited-readability-*.util.ts`) استفاده یا کپی نمی‌شود.
3. **[قطعی]** Declaration فعلی EPI در دیتابیس Dev **خالی** است: `registries = 0` و `bindings = 0`. حذف EPI به مهاجرت داده نیاز ندارد. تنها دسترسی فعال، **۵ Predicate Enterprise** نقش «دسترسی محدود به رکوردهای تخصیصی» است، روی `person`، `eventLead`، `eventRegistration`، `registrationPayment` و `salesInteraction`.
4. **[قطعی]** مسیرهای نوشتن Repository همین امروز **گیت را در WHERE همان UPDATE، DELETE و RESTORE** با نوع عملیات اعمال می‌کنند (`workspace-repository.ts:1506-1508,1137,1471`). در نتیجه بررسی «وضعیت قبلی» اتمی و از قبل موجود است. فقط «وضعیت بعدی» یک بررسی AGPL مشترک می‌خواهد (بخش ۷).

**برآورد جدید [تخمین]:**
- اجرای ترتیبی: **۱۶۴ تا ۲۲۰ نفرساعت** (۲۱ تا ۲۸ روز کاری)
- با ۲ مجری: **۱۴ تا ۱۸ روز تقویمی**
- با ۴ مجری: **۱۰ تا ۱۳ روز تقویمی**

جزئیات در بخش ۱۴ آمده است.

---

## ۴. جدول استفاده مجدد از سورس

وضعیت‌ها: REUSE (بدون تغییر)، EXTEND (توسعه محدود)، REFACTOR (ساده‌سازی ضروری)، REMOVE (حذف)، NEW (جدید).

| جزء | فایل و خطوط | وضعیت | دلیل | حجم [تخمین] |
|---|---|---|---|---|
| `buildRowAccessPolicy` | `engine/twenty-orm/utils/build-row-access-policy.util.ts:15-89` | **EXTEND** | گیت EPI (`:30-45`) با گیت بومی جایگزین می‌شود. ترتیب و ترکیب AND و قرارداد `open`/`denied`/`gated` بدون تغییر می‌ماند. | حدود ۳۰ خط |
| `buildEntityPermissionScopeGate` | `engine/twenty-orm/entity-permission-scope/utils/build-entity-permission-scope-gate.util.ts:1-221` | **REFACTOR، سپس REMOVE** | الگوی `EXISTS` بازگشتی روی والد زنده (`:117-179`) به کامپایلر مسیر منتقل می‌شود. Anchor و Registry (`:41-111`) حذف می‌شوند. | ۶۰ خط منتقل، ۱۶۰ خط حذف |
| `getEntityPermissionScopeIndex` | `…/get-entity-permission-scope-index.util.ts` (۴۳۵ خط) | **REMOVE** | فقط Registry و Anchor و Binding را ایندکس می‌کند. منبع جدید سیاست، `objectsPermissions` است. | −۴۳۵ |
| `resolveAdmittedAnchorUniversalIdentifiers` | `…/resolve-admitted-anchor-universal-identifiers.util.ts` (۶۴) | **REMOVE** | مدل Anchor حذف می‌شود. | −۶۴ |
| `resolveEntityPermissionScopeWriteRefusal` | `…/resolve-entity-permission-scope-write-refusal.util.ts:20-94` | **REMOVE** | فهرست ممنوعیت‌ها با بررسی وضعیت بعدی جایگزین می‌شود (بخش ۷). | −۸۱ |
| `parseEntityPermissionScopeDeclaration` و تایپ‌ها | `…/parse-…util.ts`، `…/types/*.ts` | **REMOVE** | ذخیره‌ساز به `objectPermission` منتقل می‌شود. الگوی «malformed یعنی deny» در Validator جدید تکرار می‌شود. | −۱۵۰ |
| ذخیره Declaration (Service، Resolver، Cache، Module) | `engine/metadata-modules/entity-permission-scope/**` (۷۸۹ خط) | **REMOVE** | داده زنده ندارد. قفل و Audit با چرخه بومی متادیتا جایگزین می‌شود. | −۷۸۹ |
| `resolveRowAccessPolicySubject` | `engine/twenty-orm/repository/workspace-repository.ts:2205-2225` | **REUSE** | `objectsPermissions` نقش‌های مؤثر را از `rolePermissionConfig` می‌آورد (`engine/twenty-orm/utils/resolve-object-records-permissions.util.ts:14-60`). سیاست داخل همین شیء حمل می‌شود. شناسه عضو در `principalIds` هست. | ۰ |
| `resolveRowAccessPolicyEnvironment` | `workspace-repository.ts:2227-2241` | **EXTEND** | فیلد `entityPermissionScopeDeclaration` حذف می‌شود. `currentWorkspaceMemberId` صریح افزوده می‌شود. | حدود ۱۰ |
| `RowAccessPolicy*` types | `engine/twenty-orm/types/row-access-policy.type.ts:15-51` | **EXTEND** | فیلد EPI حذف می‌شود. `currentWorkspaceMemberId?: string` افزوده می‌شود. | حدود ۸ |
| `combineSqlConditions` | `engine/twenty-orm/utils/combine-sql-conditions.util.ts` | **REUSE** | ترکیب AND. یک تابع OR کنار آن افزوده می‌شود. | +۲۰ |
| `WorkspaceRepository`: اعمال گیت روی alias و JOIN | `workspace-repository.ts:2088-2170` | **REUSE** | همه aliasها، `markRowLevelPermissionApplied` و نوع عملیات | ۰ |
| `WorkspaceRepository`: نوشتن | `:927-1020` (insert)، `:1022-1180` (batch)، `:1481-1665` (mutation)، `:719-725` (`runAtomically`) | **EXTEND** | بررسی مشترک وضعیت بعدی (بخش ۷) | حدود ۸۰ |
| `WorkspaceRepository`: بخش EPI | `:1864-1912,1914-2008,2010-2045` و فراخوانی‌ها در `:974-981,1037-1040,1494-1533` | **REMOVE** | با بررسی مشترک جایگزین می‌شود. | حدود −۲۲۰ |
| `WorkspaceRepository`: سرکوب رویداد | `:1874-1885` | **REMOVE** | با گیت مشترک رویداد جایگزین می‌شود (بخش ۹). | −۱۲ |
| `WorkspaceDataSource.buildRepositoryForObjectMetadataId` | `engine/twenty-orm/datasource/workspace-data-source.ts:186-250` | **EXTEND** | گارد مرکزی Bypass (بخش ۸) | حدود ۶۰ |
| `WorkspaceSelectQueryBuilder` | `engine/twenty-orm/query-builder/workspace-select-query-builder.ts:72,635-647,1196-1200` | **REUSE** | Hook همزمان کافی است، چون موتور جدید شبکه یا I/O ندارد. | ۰ |
| `WorkspaceRolesPermissionsCacheService` | `engine/metadata-modules/role/services/workspace-roles-permissions-cache.service.ts:118-233` | **EXTEND** | خواندن ستون‌های جدید، و گذر ارث سطح موجودیت پس از حلقه | حدود ۱۰۰ |
| `computePermissionIntersection` | `engine/twenty-orm/utils/compute-permission-intersection.util.ts:31-146` | **EXTEND** | الحاق سیاست هر نقش در آرایه، با معنای AND | حدود ۲۰ |
| `resolvePrincipalIdsFromAuthContext` | `engine/twenty-orm/utils/resolve-principal-ids-from-auth-context.util.ts:10-36` | **REUSE** | شناسه عضو از `authContext.workspaceMemberId` (`:31`) | ۰ |
| `ObjectPermissionEntity` | `engine/metadata-modules/object-permission/object-permission.entity.ts:24-66` | **EXTEND** | دو ستون `jsonb nullable`: `recordAccessPolicy` و `inheritsObjectPermissionsFrom` | حدود ۲۰، به‌علاوه migration تولیدی |
| تنظیم ویژگی Syncable | `engine/metadata-modules/flat-entity/constant/all-entity-properties-configuration-by-metadata-name.constant.ts:1513-1543` | **EXTEND** | دو ویژگی با `toCompare: true` | حدود ۱۰ |
| Validator مجوز شیء | `flat-object-permission-validator.service.ts:17-160` | **EXTEND** | ساختار، وجود فیلد، مقصد عضو، DAG و بودجه هزینه | حدود ۲۲۰ |
| Validator حذف فیلد | `…/validators/services/flat-field-metadata-validator.service.ts:276` | **EXTEND** | رد حذف فیلدی که سیاستی به آن ارجاع دارد | حدود ۵۰ |
| `ObjectPermissions` (shared) | `packages/twenty-shared/src/types/ObjectPermissions.ts:5-13` | **EXTEND** | `recordAccessPolicies?` و `inheritsObjectPermissionsFrom?` | حدود ۱۰ |
| Manifest نقش اپ | `packages/twenty-shared/src/application/roleManifestType.ts`؛ `packages/twenty-sdk/src/sdk/define/roles/define-role.ts`؛ مبدل `from-flat-object-permission-to-object-permission-manifest.util.ts` | **EXTEND** | تعریف سیاست در اپ‌ها و مهاجرت نقش تخصیصی | حدود ۸۰ |
| فرم نقش (AGPL) | `settings/roles/role-permissions/object-level-permissions/object-form/components/SettingsRolePermissionsObjectLevelObjectForm.tsx:59-66,180-190` | **EXTEND** | جایگزینی بخش Enterprise با بخش AGPL جدید و حذف گیت `BillingEntitlementKey.RLS` | حدود ۳۰ |
| بخش رکورد Enterprise | `…/record-level-permissions/**` (۱۸ فایل [E]) | **غیرقابل استفاده** | Enterprise است. دست نمی‌خورد و فقط از فرم جدا می‌شود. | ۰ |
| Select نقش | `settings/roles/components/SettingsRolesDefaultRole.tsx:79-94` | **REUSE** (الگو) | Select نقش Workflow | — |
| زیرساخت متادیتای پویا | `objectMetadata.readability` و `readabilityParentFieldUniversalIdentifiers` | **REUSE** | قاعده ارث پیش‌فرض اشیای سیستمی | ۰ |
| Workflow | `modules/workflow/workflow-executor/services/workflow-execution-context.service.ts:92-133`؛ `engine/core-modules/workflow/entities/workflow.entity.ts:34-80` | **EXTEND** | نقش هر Workflow و حذف fallback | حدود ۱۲۰ |
| حذف نقش | `engine/metadata-modules/role/role.service.ts:318-448,508` | **EXTEND** | رد حذف نقش در حال استفاده | حدود ۶۰ |
| گیت رویداد | ۴ مصرف‌کننده (بخش ۹) | **EXTEND**، و سرویس جدید **NEW** | — | ۴۰، به‌علاوه ۲۲۰ |

**جمع کد [تخمین، بدون تست]:**
- REUSE: حدود ۴,۰۰۰ خط مسیر داده و مجوز موجود (Repository، QueryBuilder، کش و Validatorها)
- REMOVE: حدود **۱,۹۵۰** خط (EPI و نقاط اتصال آن)
- EXTEND/REFACTOR: حدود **۹۵۰** خط
- NEW: حدود **۱,۹۰۰** خط محصول، به‌علاوه حدود **۲,۹۰۰** خط تست

---

## ۵. موتور واحد مبتنی بر مسیر رابطه‌ای

### ۵.۱ ایده

هر سه نوع دسترسی یک چیزند: **«یک مسیر رابطه از رکورد که به یک پایانه می‌رسد»**. دو نوع پایانه داریم:

- `member`: پایانه، رکورد WorkspaceMember جاری است.
  - شخصی: `[salesOwner]`
  - گروهی: `[branch, branchMemberships, workspaceMember]`
  - سازنده: پایانه ACTOR، یعنی `createdBy`
- `inherit`: پایانه، سیاست کامل موجودیت مقصد است.
  - مستقیم: `[company]`
  - چندسطحی: `[invoiceItem]` از جزئیات، که خودش ارث دارد.
  - معکوس: `[items]` (ONE_TO_MANY)

یک کامپایلر مسیر (حدود ۳۵۰ خط) جایگزین سه موتور جدا می‌شود. **این کار حجم را کم می‌کند [تخمین]:** سه پیاده‌سازی جدا (شخصی ستونی، گروهی با Registry و ارثی بازگشتی) روی هم حدود ۷۰۰ تا ۹۰۰ خط بودند، و EPI امروز حدود ۱,۷۰۰ خط است.

### ۵.۲ قرارداد TypeScript

فایل جدید: `packages/twenty-shared/src/types/RecordAccessPolicy.ts`

```ts
export type RecordAccessPathStep = {
  // a RELATION or MORPH_RELATION field of the current object; for MORPH every
  // sibling target of the morph group is followed
  fieldUniversalIdentifier: string;
};

export type RecordAccessRule =
  | { kind: 'member'; path: RecordAccessPathStep[] }
  | { kind: 'creator' }
  | { kind: 'inherit'; path: RecordAccessPathStep[] };

export type RecordAccessRuleSet = {
  match: 'any' | 'all';
  rules: RecordAccessRule[];
};

export type RecordAccessPolicy = {
  read: 'all' | RecordAccessRuleSet;
  write: 'same-as-read' | 'all' | RecordAccessRuleSet;
};
```

تغییر `packages/twenty-shared/src/types/ObjectPermissions.ts`:

```ts
export type ObjectPermissions = {
  // ...existing fields
  // one entry per effective role; every entry must hold (intersection = AND)
  recordAccessPolicies?: RecordAccessPolicy[];
  inheritsObjectPermissionsFrom?: string[]; // object universal identifiers
};
```

ستون‌های جدید `ObjectPermissionEntity`:
- `recordAccessPolicy jsonb NULL` (به شکل `RecordAccessPolicy`)
- `inheritsObjectPermissionsFrom jsonb NULL` (به شکل `string[]`)

`NULL` یعنی رفتار فعلی، یعنی بدون محدودیت رکورد.

قرارداد کامپایلر سرور. فایل جدید: `engine/twenty-orm/record-access/utils/build-record-access-gate.util.ts`

```ts
export type RecordAccessGateInput = {
  context: RowAccessPolicyContext;   // existing type
  target: RowAccessPolicyTarget;     // existing type
  buildReferencedPolicy: (target: RowAccessPolicyTarget) => RowAccessPolicy;
  visitedObjectMetadataIds: ReadonlySet<string>;
};

export const buildRecordAccessGate: (input: RecordAccessGateInput) => RowAccessPolicy;
```

### ۵.۳ شبه‌کد

```text
buildRecordAccessGate(ctx, target):
  policies = ctx.subject.objectsPermissions?[target.object.id]?.recordAccessPolicies
           ?? implicitInheritedPolicy(target.object)        // ۵.۴
  if policies empty                       -> open
  if target.object in visited             -> denied          // cycle, fail-closed
  ruleSetFor(policy) = target.op == 'select' ? policy.read
                     : policy.write == 'same-as-read' ? policy.read : policy.write
  conditions = for each policy: compileRuleSet(ruleSetFor(policy))  // 'all' -> TRUE
  return AND(conditions)                  // one role = one entry

compileRuleSet(set): combine(set.match == 'any' ? OR : AND, set.rules.map(compileRule))

compileRule(rule, alias, object):
  creator -> me ? alias."createdByWorkspaceMemberId" = :me : FALSE
  member/inherit -> compilePath(rule.path, 0, alias, object)

compilePath(steps, i, alias, object):
  if i == steps.length:
     member  -> object is workspaceMember && me ? alias."id" = :me : FALSE
     inherit -> p = buildReferencedPolicy({alias, object, op:'select', visited+object})
                p.open -> TRUE ; p.denied -> FALSE ; p.gated -> p.sql
  field = resolve(steps[i])                 // missing -> FALSE (fail-closed)
  MANY_TO_ONE and last member step to workspaceMember:
     -> alias."<fk>" = :me                  // no subquery
  MANY_TO_ONE -> EXISTS(SELECT 1 FROM T x WHERE x.id = alias."<fk>"
                        AND x."deletedAt" IS NULL AND compilePath(i+1, x))
  ONE_TO_MANY -> EXISTS(SELECT 1 FROM T x WHERE x."<inverseFk>" = alias.id
                        AND x."deletedAt" IS NULL AND compilePath(i+1, x))
  MORPH       -> OR over every sibling target field of the morph group
  budget: steps <= 4 per rule, subqueries <= 12 per object policy
          (validator rejects; at runtime exceeding means FALSE)
```

- **[قطعی]** پارامترها با `:name` و نام تصادفی ساخته می‌شوند، مانند الگوی موجود EPI (`build-entity-permission-scope-gate.util.ts:45`).
- **[قطعی]** شناسه‌ها با `escapeIdentifier` (همان فایل، `:22`) و جدول‌ها با `environment.resolveTableExpression` ساخته می‌شوند.

### ۵.۴ ارث پیش‌فرض اشیای سیستمی (بدون پیکربندی)

اگر `object.readability === 'INHERITED'` باشد و نقش برای آن سیاستی تعریف نکرده باشد، سیاست ضمنی این است:

```text
{ read: { match: 'any', rules: [ ...parentFields.map(f => ({ kind: 'inherit', path: [f] })), { kind: 'creator' } ] }, write: 'same-as-read' }
```

**فقط وقتی فعال می‌شود که حداقل یک والد `gated` باشد.** اگر همه والدها `open` باشند، نتیجه `open` است و رفتار فعلی بدون تغییر می‌ماند. با این قاعده، یادداشت، وظیفه، پیوست، Timeline و هدف‌های پیام و تقویم **بدون هیچ پیکربندی** از رکورد اصلی پیروی می‌کنند.

قاعده `creator` جلوی پنهان شدن یادداشت بی‌هدف را از سازنده‌اش می‌گیرد. این یک **تصمیم معمار** است.

### ۵.۵ دسترسی شخصی

| پرسش | پاسخ |
|---|---|
| مبنا | فیلد RELATION موجود با `MANY_TO_ONE` به `workspaceMember`، مثل `assignee` یا `assignedTo`. فیلد موازی ساخته نمی‌شود. |
| SQL | `t."assigneeId" = :me`؛ بدون زیرکوئری |
| بدون مسئول | دیده نمی‌شود (fail-closed)، مگر قاعده دیگری در OR باشد. |
| API Key و Application بدون عضو | `FALSE` برای قاعده عضو، مگر نقش `all` باشد. |

### ۵.۶ دسترسی گروهی (چند گروه، بدون نقش برای هر گروه)

- **گروه** یک رکورد از یک موجودیت پویا است، مثلاً `branch` با رکوردهای تهران، اصفهان و شیراز.
- **عضویت** با موجودیت پویای واسط ساخته می‌شود، مثلاً `branchMembership {branch → branch, workspaceMember → workspaceMember}`، که با UI بومی رکوردها مدیریت می‌شود.
- **مسیر:** `[branch, branchMemberships, workspaceMember]`
- **SQL:** `EXISTS (SELECT 1 FROM branch b WHERE b.id = t."branchId" AND b."deletedAt" IS NULL AND EXISTS (SELECT 1 FROM branchMembership m WHERE m."branchId" = b.id AND m."deletedAt" IS NULL AND m."workspaceMemberId" = :me))`
- دو کاربر با **نقش یکسان** بسته به عضویتشان رکوردهای متفاوتی می‌بینند. عضویت مستقل از نقش است.
- **لغو فوری:** عضویت در SQL زنده خوانده می‌شود و کش نمی‌شود، پس بلافاصله و در همه Instanceها اعمال می‌شود. [فرضیه قوی؛ نیازمند تست در ACCESS-05]
- **[فرضیه، نیازمند تست در ACCESS-01]** امکان ساخت فیلد رابطه از شیء سفارشی به `workspaceMember` در UI متادیتای بومی.

### ۵.۷ دسترسی ارثی

| مورد | پشتیبانی |
|---|---|
| MANY_TO_ONE (مستقیم) | `EXISTS` روی والد |
| ONE_TO_MANY (معکوس) | `EXISTS` روی فرزند، مثلاً فاکتوری که حداقل یک قلم قابل‌دیدن دارد. |
| MORPH | OR روی همه فیلدهای هم‌گروه morph |
| MANY_TO_MANY | دو گام از طریق موجودیت واسط (ONE_TO_MANY سپس MANY_TO_ONE) |
| چندسطحی | `inherit` بازگشتی؛ شرکت، فاکتور، اقلام و جزئیات |
| رابطه اختیاری (FK خالی) | `FALSE` برای آن قاعده؛ OR با قاعده‌های دیگر ممکن است. |
| والد حذف‌شده | `deletedAt IS NULL` یعنی فرزند پنهان. حذف سخت با `SET NULL` هم پنهان می‌کند. |
| چرخه | Validator ذخیره، گراف «شیء به مقصد inherit» را برای هر نقش DAG نگه می‌دارد. در اجرا، مجموعه `visited` تکرار را deny می‌کند. |
| AND و OR | `match: 'any' \| 'all'` برای هر مجموعه |
| عمق ۳ فعلی | **لازم نیست.** با DAG و بودجه (۴ گام برای هر قاعده و ۱۲ زیرکوئری برای هر سیاست) جایگزین می‌شود. زنجیره بومی پیوست، یادداشت، هدف یادداشت و شخص ۳ گام است؛ شرکت، فاکتور، اقلام و جزئیات هم به ۳ گام ارث و ۱ گام عضو نیاز دارد که از عدد ثابت ۳ بیشتر است. [قطعی برای گراف] |

### ۵.۸ ارث مجوز موجودیت (مستقل از رکورد)

- **ستون:** `inheritsObjectPermissionsFrom: string[]` روی `objectPermission`.
- **کش نقش:** پس از حلقه محاسبه هر شیء، یک گذر توپولوژیک اجرا می‌شود: `canX(o) &&= canX(source)` برای هر منبع.
- **چرخه:** همه اعضای چرخه `false` می‌شوند (fail-closed) و Validator ذخیره هم آن را رد می‌کند.
- **جهت:** روی همان شیئی تنظیم می‌شود که وابسته است.
  - «فاکتور ← اقلام»: فاکتور بدون مجوز اقلام پنهان می‌شود.
  - یا برعکس، روی اقلام.
- **هزینه برای هر رکورد: صفر**؛ فقط در محاسبه کش اجرا می‌شود.

### ۵.۹ نقش‌های چندگانه

- **[قطعی]** `unionOf` فقط یک نقش را می‌پذیرد (`resolve-object-records-permissions.util.ts:39-51`).
- `intersectionOf` از `computePermissionIntersection` استفاده می‌کند. آرایه `recordAccessPolicies` الحاق می‌شود، یعنی AND. پس نقش ترکیبی هرگز بیشتر از هر جزء نمی‌بیند.

---

## ۶. ساده‌سازی EPI

| پرسش | پاسخ |
|---|---|
| اجزای غیرضروری | Registry، Anchor، Binding، Admission با grant صریح روی Anchor، Index (۴۳۵ خط)، سرویس Declaration، Resolver، کش و ماژول، فهرست ممنوعیت نوشتن، شمارش رکوردهای ungated و سرکوب رویداد. همه **REMOVE** هستند. |
| اجزای حفظ‌شدنی | الگوی `EXISTS` بازگشتی روی والد زنده با سیاست کامل والد (`build-entity-permission-scope-gate.util.ts:117-179`)؛ الگوی fail-closed؛ تست‌های امنیتی EPI به‌عنوان سناریو، با بازنویسی روی قرارداد جدید. |
| Declaration فعلی | از نظر فنی قابل استفاده است، اما **حذف می‌شود.** ستون `objectPermission` چرخه عمر بومی دارد و Declaration داده زنده ندارد. |
| شیء مستقل برای هر گروه | حذف؛ گروه رکورد یک موجودیت است (۵.۶). |
| محدودیت Custom Object | حذف؛ کامپایلر هر شیء دارای `objectPermission` را می‌پذیرد، چه استاندارد چه پویا. |
| مهاجرت داده | EPI خالی است، پس فقط کلید KV `ENTITY_PERMISSION_SCOPE_DECLARATION` با یک upgrade command پاک می‌شود. ۵ Predicate Enterprise در ACCESS-04 به `member:[assignee]` یا `member:[assignedTo]` تبدیل می‌شوند. |

### محدودیت `target.operationType !== 'select'` [قطعی]

`build-entity-permission-scope-gate.util.ts:146-151`: برای هر عملیات غیر از select، ارجاع فقط وقتی پذیرفته است که FK خالی باشد (`IS NULL`). در نتیجه هر رکورد پیوندشده غیرقابل‌نوشتن می‌شود.

**جایگزین معتبر:**

| وضعیت | کنترل |
|---|---|
| وضعیت قبلی (update، delete، restore) | کامپایل قاعده‌های `write` با `inherit` بازگشتی. در `inherit` والد با `op:'select'` بررسی می‌شود، یعنی والد باید **قابل‌دیدن** باشد. اگر معمار بخواهد، والد باید **قابل‌ویرایش** هم باشد: `op` به‌صورت گزینه `parentMustBeWritable` منتقل می‌شود. |
| وضعیت بعدی | بررسی مشترک بخش ۷ |

بنابراین حذف محدودیت **بدون جایگزین** انجام نمی‌شود.

---

## ۷. کنترل عملیات داده

### ۷.۱ کنترل‌های موجود [قطعی]

| عملیات | کنترل وضعیت قبلی | محل |
|---|---|---|
| Update، Delete، SoftDelete، Restore | گیت در WHERE همان دستور، با نوع عملیات | `workspace-repository.ts:614-707` → `runMutation` `:1506-1508` |
| Batch update | `resolveWritableRecordIds`، سپس WHERE گیت‌شده برای هر رکورد | `:1042-1048,1133-1137,1456-1479` |
| Insert | مجوز شیء و فیلد | `:968-972` |
| Upsert و Save | از insert و update در `runAtomically` | `:743-760,819-850,719-725` |
| Merge | `transactionScope.getRepository` با نقش کاربر، یعنی همان مسیر update و delete | `engine/api/common/common-query-runners/common-merge-many-query-runner.service.ts:370,496` |
| Import | از createMany و upsert | همان مسیر |
| Export | از find با نقش کاربر. ممنوعیت EPI در `engine/core-modules/record-export/services/record-export.workspace-service.ts:545-577` | **REMOVE** آن ممنوعیت |
| وضعیت بعدی | Validator **Enterprise** `validateRLSPredicatesForRecords` (`:983,1126,1585`)، و EPI | با بررسی AGPL جایگزین می‌شود. |

### ۷.۲ یک Validator مشترک: «پذیرش پس از نوشتن» [فرضیه؛ آزمون در ACCESS-02]

فایل جدید: `engine/twenty-orm/record-access/utils/build-record-access-admission-query.util.ts`. متد جدید `WorkspaceRepository.assertWrittenRecordsAdmitted(ids)`:

```text
if bypass || policy(insert/update) is open -> return
SELECT t.id FROM <table> t WHERE t.id = ANY(:ids) AND (<write gate>) AND (<read gate>)
-- plus, for every written MANY_TO_ONE FK whose target object is gated:
--   EXISTS(target visible)  -> cannot link to an invisible record
if count != ids.length -> throw PermissionsException (transaction rolls back)
```

- **محل فراخوانی:** پس از `executeRaw` در `runInsert` (`:1002`)، پس از `morphAndExecute` در `runMutation` برای update و restore (`:1617`)، و پس از هر update در `runBatchUpdate`.
- **اتمی بودن:** اگر سیاست شیء `gated` باشد، عملیات داخل `runAtomically` اجرا می‌شود. دستور نوشتن و بررسی در **یک تراکنش**اند و شکست بررسی یعنی rollback.
- **TOCTOU:**
  - وضعیت قبلی در WHERE همان دستور نوشتن است، پس بدون فاصله زمانی.
  - وضعیت بعدی در همان تراکنش است.
  - تنها پنجره باقی‌مانده لغو هم‌زمان عضویت در READ COMMITTED است، با همان معنای خواندن بومی. **[نیازمند تست]** دو تراکنش هم‌زمان.
- **پوشش:** Create، Update، Restore، Upsert، Save، Merge (update و delete داخلی)، Import، تغییر مسئول، تغییر گروه و تغییر رابطه. **همه با همین یک بررسی**؛ Validator جداگانه برای هر عملیات ساخته نمی‌شود.
- **هزینه:** یک کوئری PK برای هر دسته نوشتن، نه برای هر رکورد.
- **حذف شود:** `assertEntityPermissionScopeWriteIsAdmitted`، `assertInsertedEntityPermissionScopesAreAdmitted`، `countUngatedEntityPermissionScopedRecords` و ممنوعیت «update filtered through relations» (`:2031-2036`).
- `validateRLSPredicatesForRecords` (Enterprise) دست نمی‌خورد. پس از مهاجرت ACCESS-04، Predicate فعالی ندارد و بی‌اثر می‌شود.

### ۷.۳ فایل‌ها و پیوست‌ها

`attachment` با `readability = INHERITED` قاعده ضمنی بخش ۵.۴ را می‌گیرد. FILES-field همگام‌سازی فایل را از `filesFieldSync` انجام می‌دهد (`:944-963,1544-1567`) و تغییر نمی‌کند.

---

## ۸. حل متمرکز Bypass

### ۸.۱ طبقه‌بندی ۲۸۷ مورد

نگاشت از شمارش ناحیه‌ای ممیزی قبلی است [تخمین ناحیه‌ای].

| دسته | نواحی (مورد) | جمع | اقدام |
|---|---|---|---|
| سیستمی واقعی | upgrade (۱۲)، billing (۳)، record-position (۴)، trash-cleanup (۱)، timeline (۷)، dashboard (۱)، record-share (۴، Enterprise) | حدود ۳۲ | بدون تغییر |
| مدیریتی مجاز | core workflow sync (۲۴)، user، user-role، user-workspace، workspace-invitation، approved-access-domain، auth، view و page-layout (حدود ۲۰) | حدود ۴۴ | بدون تغییر |
| Worker | emailing (۱۹)، contact-creation (۸)، messaging blocklist (۳)، calendar (۲)، match-participant (۳) | حدود ۳۵ | بدون تغییر؛ خروجی به کاربر فقط از رویداد یا Repository گیت‌شده می‌رسد. |
| Workflow | workflow common (۱۲)، runner (۱۰)، trigger (۸)، builder (۵؛ شامل S2)، status (۴)، fallback اجرای خودکار (۱) | حدود ۴۰ | S2 به‌علاوه fallback (بخش ۹) |
| Application و API Key | `engine/api/common` (۱)، `workflow-execution-context` (۱) | ۲ | حذف fallback |
| به نمایندگی از کاربر | quotation (۱۰۹ در ۲۶ فایل)، record-access (۲)، note و task query-hooks (۴)، AI (۳)، navigate (۱؛ S1)، related-person-ids (۱؛ S4) | حدود ۱۲۰ | گارد مرکزی، به‌علاوه اصلاح S1 تا S4 |
| ناامن | S1، S2، S3 (context پیش‌فرض سیستم) و S4 | ۴ | اصلاح موردی |
| باقی‌مانده و تکی | حدود ۱۰ | — | بازبینی در ACCESS-05 |

### ۸.۲ گارد مرکزی

در `WorkspaceDataSource.buildRepositoryForObjectMetadataId` (`workspace-data-source.ts:206-210`):

```text
if requested bypass AND ambient this.authContext is user or apiKey (not system)
   repository.options.recordAccessFloor = objectsPermissions of the ambient principal
WorkspaceRepository.applyRowLevelPermissionPredicates:
   if bypass and recordAccessFloor defined and op == 'select'
      -> apply only buildRecordAccessGate(recordAccessFloor)   // never wider than the caller
```

- **[فرضیه]** این گارد **همه Bypassهای ضمنی** در مسیر درخواست کاربر را پوشش می‌دهد (حدود ۱۲۰ مورد، شامل quotation)، بدون تغییر call site و بدون Flag یا Reason.
- مجوز شیء همچنان Bypass می‌شود، پس کارهای حسابداری سیستمی نمی‌شکنند. فقط **دیدن رکورد** به سقف کاربر محدود می‌شود.
- نوشتن‌های Bypass (bookkeeping) تغییر نمی‌کنند.

**مسیرهای خارج از گارد** (context صریح سیستم با `buildSystemAuthContext`) **باید موردی اصلاح شوند:**

| شناسه | فایل:خط | اصلاح |
|---|---|---|
| S1، AI navigate | `engine/core-modules/tool/tools/navigate-tool/navigate-app-tool.ts:344-357` | ارسال `authContext` کاربر ابزار و حذف `shouldBypassPermissionChecks` |
| S2، فرم Workflow | `modules/workflow/workflow-builder/workflow-version-step/workflow-version-step-operations.workspace-service.ts:723,759-768` | خواندن رکورد پیش‌فرض فرم با context کاربر ویرایشگر |
| S3، Favorites | `engine/metadata-modules/navigation-menu-item/services/navigation-menu-item-record-identifier.service.ts:33-38,63-84` | `authContext` اجباری شود، بدون پیش‌فرض سیستم؛ فراخواننده‌ها context کاربر را بفرستند. |
| S4، Calendar و Messaging | `engine/core-modules/related-person-ids/services/related-person-ids.service.ts:68,85-89` | ریشه با Repository گیت‌شده کاربر خوانده شود. |
| مالکیت مشتری | `modules/record-access/services/customer-ownership.service.ts:181-190,261-263,300-303` | تشخیص نقش محدود از `recordAccessPolicies` (ACCESS-04)؛ Bypassها فقط برای یکپارچگی داده |

**SQL خام [قطعی، فهرست `rg`]:**

| گروه | فایل‌ها | وضعیت |
|---|---|---|
| core schema | `engine/core-modules/workflow/services/*` و `workflow-core-consistency` | سیستمی |
| قفل | `quotation/utils/*-lock.util.ts` (Advisory lock) | داده کاربر برنمی‌گرداند. |
| timeline | `modules/timeline/repositories/timeline-activity.repository.ts:345` | نوشتن سیستمی؛ خواندن Timeline از Repository گیت‌شده |
| جستجو | `engine/core-modules/search/services/search.service.ts:407-418` | فقط `set_config`؛ داده از Repository با نقش |
| AI history | `engine/metadata-modules/ai/ai-history/services/agent-history-storage.service.ts:42-203` | سیستمی |
| workflow cron، run log، messaging campaign | فایل‌های مربوط | Worker |
| quotation services | quotation services | ACCESS-05: تأیید اینکه هیچ‌کدام رکورد اشیای دارای سیاست را مستقیم به کاربر برنمی‌گرداند. **[نیازمند تست]**؛ بدون تغییر Quotation در این ممیزی |

---

## ۹. Workflow و رویدادها

### ۹.۱ Workflow

| نیاز | طراحی |
|---|---|
| اجرای دستی | **REUSE**؛ نقش و `authContext` کاربر (`workflow-execution-context.service.ts:54-90`). شناسه عضو در `authContext` هست (`:76-82`). |
| اجرای خودکار | ستون `executionRoleId uuid NULL` روی `core.workflow` (`workflow.entity.ts`، با الگوی `@WasIntroducedInUpgrade` در `:44-80`)، به‌علاوه upgrade command در `database/commands/upgrade-version-command/2-42/`. `buildApplicationExecutionContext` (`:92-133`) از `workflow.executionRoleId` استفاده می‌کند. |
| بدون fallback | حذف `:105-117`. اگر نقش تعیین نشده باشد، **اجرا رد می‌شود** و خطای «نقش اجرا تعیین نشده» در run log ثبت می‌شود. |
| مهاجرت Workflowهای موجود | upgrade command نقش فعلی `application.defaultRoleId` را در `executionRoleId` کپی می‌کند. **تصمیم معمار:** اگر آن مقدار تهی است، فیلد تهی می‌ماند و اجرا تا تعیین نقش رد می‌شود. |
| اعتبار انتخاب | Validator: نقش وجود دارد، `canBeAssignedToUsers` یا نقش عمومی است، و تنظیم‌کننده یا مجوز ROLES دارد یا خودش همان نقش را دارد. |
| حذف نقش در حال استفاده | `role.service.ts:318-448`: پیش از `rebindTargetsOfRoleToDeleteToDefaultRole` (`:416`)، اگر عضو، API Key، اپ (`defaultRoleId`) یا Workflow (`executionRoleId`) دارد، **رد** شود. |
| UI | Select نقش در فرم‌های تریگر (`workflow/workflow-trigger/components/WorkflowEditTrigger{DatabaseEvent,Cron,Webhook}Form.tsx`)، با الگوی `SettingsRolesDefaultRole.tsx:79-94` |

### ۹.۲ رویدادها

- **[قطعی]** گیت فعلی Enterprise است (`engine/core-modules/record-share/services/record-access-policy.service.ts:69-115`؛ تایپ `…/types/event-record-access-gate.type.ts` هم Enterprise است). این گیت سیاست جدید را نمی‌شناسد.
- **طراحی:** سرویس AGPL جدید `engine/twenty-orm/record-access/services/record-access-event-admission.service.ts` با قرارداد زیر:

```ts
export type RecordAccessEventAdmission = {
  resolveAdmittedRecordIds: (
    subject: RowAccessPolicySubject,
    snapshot: 'before' | 'after',
  ) => Promise<Set<string>>;
};

buildEventAdmission(batch: WorkspaceEventBatch<ObjectRecordEvent>): RecordAccessEventAdmission;
// admitted = enterpriseGate.resolveAdmittedRecordIds(subject)   // existing call, not modified
//          ∩ nativeAdmitted(subject, snapshot)
```

- **`nativeAdmitted`:** یک کوئری برای هر subscriber و batch، اجراشده **روی Snapshot رویداد**، نه روی جدول:

```sql
SELECT t.id FROM jsonb_populate_recordset(NULL::<schema>.<table>, :snapshots) AS t WHERE <record access gate for subject>
```

  - چون شرط کامپایل‌شده فقط به `t."col"` ارجاع می‌دهد، برای **حذف سخت** هم کار می‌کند، چون ردیف دیگر وجود ندارد. **[فرضیه؛ نیازمند تست در ACCESS-03]**
  - شرط‌های ارثی و گروهی به جدول‌های زنده والد و عضویت ارجاع می‌دهند، که درست است.
  - اگر شیء سیاست ندارد، از کوئری صرف‌نظر و همه پذیرفته می‌شوند.

| مصرف‌کننده | فایل:خط | Subject |
|---|---|---|
| Realtime | `engine/subscriptions/object-record-event/object-record-event-publisher.ts:109,226` | کاربر stream |
| Webhook | `engine/metadata-modules/webhook/jobs/call-webhook-jobs.job.ts:75-81` | `EVERYONE` (بدون عضو؛ اشیای دارای سیاست فقط با قاعده `all` خارج می‌شوند). رفتار بومی و امن. |
| Workflow Trigger | `modules/workflow/workflow-trigger/automated-trigger/listeners/workflow-database-event-trigger.listener.ts:414-445` | نقش `executionRoleId` همان Workflow |
| Logic Function Trigger | `engine/core-modules/logic-function/logic-function-trigger/triggers/database-event/call-database-event-trigger-jobs.job.ts:94,127` | نقش اپ مالک |
| Timeline و History | `engine/api/graphql/workspace-query-runner/listeners/entity-events-to-db.listener.ts` (نوشتن سیستمی) | نیازی به گیت نیست. **خواندن** Timeline از Repository گیت‌شده است و `timelineActivity` ارث ضمنی دارد (۵.۴). |
| Notification | سرویس اعلان رکوردی بومی در سرور یافت نشد [قطعی، `rg`]. | — |

**حذف، انتقال و لغو دسترسی:**
- Realtime برای هر subscriber `before` و `after` را ارزیابی می‌کند.
- اگر رکورد در `before` پذیرفته بود و در `after` نه (مثلاً تغییر مسئول یا انتقال گروه)، یک رویداد **remove** به همان subscriber ارسال می‌شود.
- Destroy روی `before` ارزیابی می‌شود.
- **[نیازمند تست]** رفتار کش Apollo فرانت با remove.

---

## ۱۰. رابط کاربری

**مسیر:** `settings/roles/role-permissions/object-level-permissions/object-form/components/SettingsRolePermissionsObjectLevelObjectForm.tsx`

```text
┌ مجوز شیء: [فاکتور] ─────────────────────────────────────────────┐
│ (جدول بومی) مشاهده ☑  ویرایش ☑  حذف ☐  حذف دائم ☐               │
│ (جدول بومی مجوز فیلدها)                                          │
├ دسترسی به رکوردها ─────────────────────────────────────────────┤
│ کدام رکوردها؟  ( ) همه   (•) محدود                              │
│   ☑ رکوردهایی که مسئولشان کاربر است  فیلد: [مسئول فروش ▾]       │
│   ☑ رکوردهای گروه‌های کاربر          فیلد گروه: [شعبه ▾]         │
│                                     عضویت از: [عضویت‌های شعبه ▾] │
│   ☐ براساس موجودیت مرتبط            رابطه: [شرکت ▾]             │
│   ☐ رکوردهایی که کاربر ساخته                                     │
│   ترکیب: (•) هر کدام کافی است  ( ) همه لازم است                   │
│ ویرایش و حذف: (•) همان رکوردها  ( ) همه  ( ) فقط رکوردهای من     │
├ وابستگی مجوز ──────────────────────────────────────────────────┤
│ ☐ اگر به [اقلام فاکتور ▾] دسترسی نیست، این موجودیت هم پنهان شود │
└────────────────────────────────────────────────────────────────┘
```

- «بدون دسترسی» همان تیک بومی «مشاهده» است و حالت تکراری ساخته نمی‌شود.
- **پیش‌نمایش متنی:** «فاکتورهایی که مسئولشان شما هستید، یا متعلق به شعبه‌هایی که عضو آن‌اید.»

| عنصر | کامپوننت موجود (AGPL) |
|---|---|
| قاب بخش و عنوان | `Section` و `H2Title` (twenty-ui)، مانند فرم فعلی |
| Radio و Checkbox | `twenty-ui/input`، و `OverridableCheckbox.tsx` |
| Select فیلد و رابطه | `@/ui/input/components/Select` (مثل `SettingsRolesDefaultRole.tsx:84`)، با گزینه‌ها از `objectMetadataItem.fields` و `relationType` |
| ذخیره | `useSaveDraftRoleToDB.ts` → `upsertObjectPermissionsMutation.ts`، با افزودن دو فیلد به ورودی |

**کامپوننت جدید:** `…/object-level-permissions/record-access/components/SettingsRolePermissionsObjectLevelRecordAccessSection.tsx`، به‌همراه ۲ زیرکامپوننت (ردیف قاعده و انتخاب‌گر عضویت). این کامپوننت جایگزین import بخش Enterprise در `:8,180` و گیت `:59-66` می‌شود.

**ملاحظات:**
- منبع عضویت فقط مسیرهایی را پیشنهاد می‌دهد که به `workspaceMember` می‌رسند (Validator همان را تضمین می‌کند). کاربر هیچ SQL، JSON یا CEL نمی‌نویسد.
- **عضویت گروهی:** UI جدید ساخته نمی‌شود. موجودیت واسط (مثلاً «عضویت شعبه») یک شیء پویا با جدول و فرم بومی رکورد است.
- **نقش پیش‌فرض بدون دسترسی:** upgrade command یک نقش استاندارد «بدون دسترسی» (همه `can*` برابر false) می‌سازد. بخش موجود `SettingsRolesDefaultRole.tsx` برای انتخاب آن استفاده می‌شود. **تصمیم معمار:** فقط برای کاربران جدید؛ نقش کاربران موجود تغییر نمی‌کند.
- **حفاظت از نقش در حال استفاده:** پیام خطای سرور (بخش ۹.۱) در `SettingsRoleSettingsDeleteRoleConfirmationModal` یا معادل آن نمایش داده می‌شود.

---

## ۱۱. عملکرد و کش

| موضوع | طراحی |
|---|---|
| شبکه خارجی | ندارد. کامپایل درون‌حافظه‌ای و همزمان است و Hook همزمان فعلی کافی است [قطعی]. |
| کوئری برای هر رکورد | ندارد. شرط در WHERE همان کوئری است؛ رویداد و نوشتن یک کوئری برای هر دسته دارند. |
| کش نقش | سیاست درون `ObjectsPermissions` و در `WorkspaceRolesPermissionsCacheService` (یک `WorkspaceCacheProvider`) است. ابطال با تغییر `objectPermission` همان مسیر بومی است [قطعی]. |
| تغییر عضویت | کش نمی‌شود و در SQL زنده خوانده می‌شود، پس فوری و در همه Instanceها اعمال می‌شود. |
| تغییر متادیتا | فیلدها با universalIdentifier به نام ستون فعلی در `flatFieldMetadataMaps` حل می‌شوند. تغییر نام بی‌اثر است و حذف فیلد ارجاع‌شده توسط Validator رد می‌شود. |
| چند Instance | کش نقش و متادیتا با نسخه‌گذاری بومی اعتبارسنجی می‌شود. عضویت کش ندارد. |
| JOIN موجود | گیت روی هر alias JOIN‌شده هم اعمال می‌شود (`workspace-repository.ts:2103-2118`). |
| EXISTS پارامتری | برای مسیرها؛ پارامترها نام تصادفی دارند. |
| شمارش، جستجو، گزارش و صفحه‌بندی | همه از `onBeforeExecute` همان WHERE را می‌گیرند (`workspace-select-query-builder.ts:637-647,1196-1200`). جستجو از Repository با نقش است (`search.service.ts:412-418`). |

**ایندکس‌ها:**

| ستون | وضعیت | اقدام |
|---|---|---|
| FK رابطه‌ها | Twenty برای join column ایندکس می‌سازد. در ممیزی قبلی ۵۱۸ از ۵۷۷ FK ایندکس داشتند، و `assigneeId` در ۸ جدول ایندکس دارد [قطعی]. | ACCESS-05 فهرست FKهای بدون ایندکس را روی مسیرهای سیاست با `EXPLAIN` بررسی می‌کند. |
| `createdByWorkspaceMemberId` | در **۱۸۳ جدول** وجود دارد و **ایندکس ندارد** [قطعی، `pg_indexes`]. | **ایندکس لازم** فقط برای اشیایی که قاعده «سازنده» دارند، از طریق index metadata بومی. پیش‌فرض اشیای INHERITED فقط وقتی والد gated است این قاعده را دارد. |
| واسط عضویت | `(workspaceMemberId)` و `(branchId)` | ایندکس ترکیبی `(workspaceMemberId, branchId) WHERE deletedAt IS NULL` پیشنهاد می‌شود. |

**عملکرد:** هیچ عددی ادعا نمی‌شود. بنچمارک ۱۰۰ هزار، ۵۰۰ هزار و ۱ میلیون رکورد در ACCESS-05 انجام می‌شود [نیازمند تست].

---

## ۱۲ و ۱۳. پنج تسک اجرایی

### قراردادهای مشترک (روز اول، پیش از شروع موازی؛ مالک ACCESS-01)

1. `packages/twenty-shared/src/types/RecordAccessPolicy.ts` و فیلدهای `ObjectPermissions` (بخش ۵.۲)
2. امضای `buildRecordAccessGate` (بخش ۵.۲)
3. نام ستون‌ها: `objectPermission.recordAccessPolicy`، `objectPermission.inheritsObjectPermissionsFrom` و `workflow.executionRoleId`
4. GraphQL: فیلدهای `recordAccessPolicy` و `inheritsObjectPermissionsFrom` در `ObjectPermissionDTO` و `UpsertObjectPermissionsInput`

### مالکیت فایل‌های مشترک (جلوگیری از تداخل)

| فایل | مالک | ترتیب ادغام |
|---|---|---|
| `workspace-repository.ts`: `:2088-2241` (اسلات، subject و environment) و حذف import EPI | ACCESS-01 | ۱ |
| `workspace-repository.ts`: `:589-1180`، `:1481-1665` و حذف `:1886-2045` (نوشتن) | ACCESS-02 | ۲ |
| `workspace-repository.ts`: `:1818-1885` (رویداد) و `recordAccessFloor` | ACCESS-03 | ۳ |
| `workspace-data-source.ts` | ACCESS-03 | — |
| `build-row-access-policy.util.ts` و `row-access-policy.type.ts` | ACCESS-01 | — |
| `role.service.ts` | ACCESS-04 (گارد حذف، با استفاده از ستون ACCESS-03) | پس از ۳ |
| `object-permission.entity.ts`، validator و cache | ACCESS-01 | — |
| فرم فرانت | ACCESS-04 | — |

---

### ACCESS-01: Native Access Core

| بند | مشخصات |
|---|---|
| هدف | موتور واحد مسیر رابطه‌ای، ذخیره بومی سیاست و ارث سطح موجودیت؛ حذف هسته EPI |
| محدوده | شخصی، گروهی، ارث رکورد (مستقیم، معکوس، MORPH، چندبه‌چند و چندسطحی)، ارث پیش‌فرض اشیای INHERITED، ارث مجوز موجودیت، Validator، کش و حذف Index و Gate و Declaration در EPI |
| فایل‌های قابل استفاده | `combine-sql-conditions.util.ts`، `resolve-principal-ids-from-auth-context.util.ts`، `resolve-object-records-permissions.util.ts`، `workspace-select-query-builder.ts`، `remove-sql-injection.util.ts` |
| تغییر | `build-row-access-policy.util.ts`، `row-access-policy.type.ts`، `workspace-repository.ts` (۲۰۸۸ تا ۲۲۴۱)، `object-permission.entity.ts`، `all-entity-properties-configuration-by-metadata-name.constant.ts`، `flat-object-permission-validator.service.ts`، `flat-field-metadata-validator.service.ts`، `workspace-roles-permissions-cache.service.ts`، `compute-permission-intersection.util.ts`، DTO و Input مجوز شیء، `twenty-shared/src/types/ObjectPermissions.ts` |
| جدید | `twenty-shared/src/types/RecordAccessPolicy.ts`؛ `engine/twenty-orm/record-access/utils/{build-record-access-gate, compile-record-access-path, resolve-record-access-path-step, build-implicit-inherited-record-access-policy}.util.ts`؛ `engine/metadata-modules/role/utils/apply-object-permission-inheritance.util.ts`؛ migration instance تولیدی (`database:migrate:generate --type fast`)؛ upgrade command حذف کلید EPI در `2-42/` |
| حذف | `engine/twenty-orm/entity-permission-scope/**` (به‌جز `resolve-entity-permission-scope-write-refusal`، که مالکش ACCESS-02 است)؛ `engine/metadata-modules/entity-permission-scope/**` و ثبت ماژول آن |
| وابستگی | هیچ |
| موازی | ACCESS-03 (Workflow، S1 تا S4 و گارد) و ACCESS-04 (UI روی قرارداد) از روز ۲ |
| معیار پذیرش | (۱) سناریوهای A، B، C و D و ترکیب AND/OR در SQL تک‌کوئری؛ (۲) چرخه در ذخیره رد و در اجرا deny شود؛ (۳) تنظیم خراب یا فیلد حذف‌شده deny بدهد؛ (۴) ارث مجوز موجودیت در کش اعمال شود؛ (۵) یادداشت، وظیفه، پیوست و Timeline از والد gated پیروی کنند؛ (۶) تست‌های EPI موجود بازنویسی و سبز شوند. |
| تست | واحد کامپایلر (هر نوع رابطه، بودجه، چرخه و fail-closed)؛ واحد Validator؛ واحد کش؛ یکپارچه GraphQL و REST برای find، count، groupBy و search با دو کاربر هم‌نقش و عضویت متفاوت |
| حجم [تخمین] | حدود ۷۵۰ خط محصول جدید، ۲۵۰ خط تغییر، حدود ۱,۶۵۰ خط حذف و حدود ۱,۱۰۰ خط تست |
| نفرساعت [تخمین] | **۴۰ تا ۵۲** |
| زمان تقویمی | ۵ تا ۶.۵ روز با یک مجری |
| ریسک و کنترل | ریسک: کیفیت SQL مسیرهای عمیق. کنترل: بودجه سخت و `EXPLAIN` در تست یکپارچه. ریسک: ساخت رابطه به `workspaceMember` از UI. کنترل: آزمون روز اول و در صورت شکست، مسیر از طریق فیلد سفارشی روی شیء عضو. |
| وضعیت تحویل | `ACCESS_01_CORE_READY_FOR_ARCHITECT_REVIEW` |

### ACCESS-02: Native Data Operations

| بند | مشخصات |
|---|---|
| هدف | کنترل اتمی نوشتن و بازگرداندن همه عملیات بومی |
| محدوده | Create، Update، Delete، Restore، Batch، Upsert، Save، Merge، Import، Export؛ تغییر مسئول، گروه و رابطه؛ پیوست و فایل؛ حذف ممنوعیت‌های EPI |
| فایل‌های قابل استفاده | `runAtomically` (`:719-725`)؛ `resolveWritableRecordIds` (`:1456-1479`)؛ merge runner؛ `filesFieldSync` |
| تغییر | `workspace-repository.ts` (۵۸۹ تا ۱۱۸۰ و ۱۴۸۱ تا ۱۶۶۵)؛ `record-export.workspace-service.ts:545-577` |
| جدید | `engine/twenty-orm/record-access/utils/build-record-access-admission-query.util.ts` |
| حذف | `resolve-entity-permission-scope-write-refusal.util.ts`؛ متدهای `assertEntityPermissionScopeWriteIsAdmitted`، `assertInsertedEntityPermissionScopesAreAdmitted` و `countUngatedEntityPermissionScopedRecords` |
| وابستگی | ACCESS-01: `buildRecordAccessGate` |
| موازی | ACCESS-03 بخش رویداد و ACCESS-04 |
| معیار پذیرش | هر عملیات فهرست‌شده برای رکورد مجاز موفق و برای رکورد غیرمجاز (قبل یا بعد) ناموفق باشد، **بدون تغییر ماندگار**؛ پیوند به رکورد نامرئی رد شود؛ Export و Import و Merge برای نقش محدود کار کنند. |
| تست | یکپارچه برای هر عملیات (حالت قبل، بعد و تراکنش)؛ آزمون هم‌زمانی دو تراکنش (لغو عضویت در میانه نوشتن) |
| حجم [تخمین] | حدود ۲۵۰ خط جدید، ۱۲۰ خط تغییر، حدود ۳۰۰ خط حذف و حدود ۷۰۰ خط تست |
| نفرساعت [تخمین] | **۲۴ تا ۳۲** |
| زمان تقویمی | ۳ تا ۴ روز |
| ریسک و کنترل | ریسک: تراکنش اضافه در مسیرهای پرتکرار. کنترل: فقط وقتی سیاست `gated` است. ریسک: Merge روی اشیای مرتبط. کنترل: آزمون Merge شخص با یادداشت و پیوست. |
| وضعیت تحویل | `ACCESS_02_DATA_OPERATIONS_READY_FOR_ARCHITECT_REVIEW` |

### ACCESS-03: Security, Workflow & Events

| بند | مشخصات |
|---|---|
| هدف | بستن مسیرهای جانبی و حفظ رویدادها و Workflow |
| محدوده | گارد مرکزی Bypass؛ S1 تا S4؛ نقش اجرای Workflow و حذف fallback؛ Worker و Application؛ گیت مشترک رویداد (Realtime، Webhook، Workflow Trigger و Logic Function)؛ حذف سرکوب رویداد؛ رویداد remove؛ تعیین تکلیف SQL خام |
| فایل‌های قابل استفاده | گیت Enterprise موجود (فقط فراخوانی، بدون تغییر)؛ `buildRecordAccessGate` |
| تغییر | `workspace-data-source.ts:186-250`؛ `workspace-repository.ts:1818-1885`؛ چهار مصرف‌کننده رویداد؛ `workflow-execution-context.service.ts:92-133`؛ `workflow.entity.ts`؛ DTO و sync هسته Workflow؛ چهار فایل S1 تا S4 و فراخواننده‌های S3؛ سه فرم تریگر فرانت |
| جدید | `engine/twenty-orm/record-access/services/record-access-event-admission.service.ts` و ماژول؛ upgrade command `2-42/…-add-workflow-execution-role-id` |
| حذف | `isEventEmissionSuppressed` و بخش EPI آن؛ fallback به Admin و bypass |
| وابستگی | بخش رویداد و گارد به ACCESS-01 وابسته‌اند. Workflow و S1 تا S4 مستقل‌اند. |
| موازی | از روز ۲: Workflow و S1 تا S4. پس از قرارداد ACCESS-01: رویداد و گارد. |
| معیار پذیرش | (۱) S1 تا S4 با نقش محدود نشت ندهند؛ (۲) Bypass ضمنی در درخواست کاربر رکورد بیش از سقف کاربر برنگرداند؛ (۳) Workflow خودکار بدون نقش اجرا نشود و با نقش فقط داده مجاز را ببیند؛ (۴) subscriber محدود رویداد رکورد غیرمجاز را نگیرد و پس از انتقال مسئول remove بگیرد؛ (۵) Webhook برای اشیای دارای سیاست فقط با `all` خارج شود. |
| تست | یکپارچه برای هر S؛ تست گارد با یک سرویس Bypass نمونه؛ تست رویداد با Snapshot حذف سخت؛ تست تریگر Workflow با نقش محدود |
| حجم [تخمین] | حدود ۵۵۰ خط جدید، ۲۵۰ خط تغییر و حدود ۸۰۰ خط تست |
| نفرساعت [تخمین] | **۴۰ تا ۵۲** |
| زمان تقویمی | ۵ تا ۶.۵ روز |
| ریسک و کنترل | ریسک: `jsonb_populate_recordset` روی ستون‌های composite یا enum. کنترل: آزمون روز اول؛ جایگزین، ارزیابی روی جدول برای رویدادهای غیرحذف و deny برای حذف سخت gated. ریسک: گارد quotation را بشکند. کنترل: گارد فقط select را محدود می‌کند؛ رگرسیون quotation در ACCESS-05. |
| وضعیت تحویل | `ACCESS_03_SECURITY_EVENTS_READY_FOR_ARCHITECT_REVIEW` |

### ACCESS-04: Native UI & Migration

| بند | مشخصات |
|---|---|
| هدف | UI در فرم بومی نقش و حذف وابستگی Enterprise |
| محدوده | بخش «دسترسی به رکوردها» و «وابستگی مجوز»؛ نقش پیش‌فرض بدون دسترسی؛ گارد حذف نقش در حال استفاده (سرور و پیام UI)؛ مهاجرت نقش «رکوردهای تخصیصی» از ۵ Predicate به `member`؛ SDK و Manifest؛ بازنویسی تشخیص نقش محدود در `customer-ownership.service.ts` |
| فایل‌های قابل استفاده | `SettingsRolePermissionsObjectLevelObjectForm.tsx` و جدول‌ها؛ `OverridableCheckbox.tsx`؛ `SettingsRolesDefaultRole.tsx`؛ `useSaveDraftRoleToDB.ts`؛ `upsertObjectPermissionsMutation.ts` |
| تغییر | فرم شیء (`:8,59-66,180-190`)؛ تایپ و Draft نقش؛ Fragmentهای GraphQL؛ `role.service.ts:318-448`؛ `packages/twenty-shared/src/application/roleManifestType.ts`؛ `packages/twenty-sdk/src/sdk/define/roles/define-role.ts`؛ مبدل Manifest؛ `packages/twenty-apps/internal/record-access/src/roles/assigned-records.role.ts`؛ `customer-ownership.service.ts:181-190` |
| جدید | `SettingsRolePermissionsObjectLevelRecordAccessSection.tsx` و دو زیرکامپوننت؛ `useRecordAccessPathOptions.ts`؛ upgrade command نقش «بدون دسترسی» در `2-42/` |
| حذف | گیت `BillingEntitlementKey.RLS` در فرم؛ `rowLevelPermissionPredicates` در نقش تخصیصی |
| وابستگی | قرارداد ACCESS-01 (روز ۱) برای UI؛ هسته ACCESS-01 برای مهاجرت؛ ستون Workflow در ACCESS-03 برای گارد حذف نقش |
| موازی | UI از روز ۲ روی قرارداد |
| معیار پذیرش | (۱) پیکربندی هر پنج حالت بدون نوشتن JSON؛ (۲) پس از مهاجرت، کاربر نقش تخصیصی دقیقاً همان رکوردهای قبل را ببیند (مقایسه شناسه‌ها قبل و بعد)، **بدون فاصله‌ای که دسترسی باز شود**؛ (۳) نقش در حال استفاده حذف نشود؛ (۴) کاربر جدید نقش بدون دسترسی بگیرد. |
| تست | Storybook و تست تعاملی فرم؛ مقایسه شناسه‌های قابل‌دیدن قبل و بعد از مهاجرت؛ تست حذف نقش |
| مهاجرت بدون شکاف | اپ نسخه جدید سیاست `member` را **پیش از** حذف Predicate نصب می‌کند (هر دو AND می‌شوند و محدودترند)؛ سپس Predicate حذف می‌شود. |
| حجم [تخمین] | حدود ۶۵۰ خط جدید، ۲۰۰ خط تغییر و حدود ۴۵۰ خط تست |
| نفرساعت [تخمین] | **۳۶ تا ۴۸** |
| زمان تقویمی | ۴.۵ تا ۶ روز |
| ریسک و کنترل | ریسک: UI انتخاب مسیر گروه برای کاربر مبهم باشد. کنترل: فقط مسیرهای معتبر پیشنهاد شود، با پیش‌نمایش متنی. ریسک: نقش پیش‌فرض کاربران موجود. کنترل: فقط کاربران جدید (تصمیم معمار). |
| وضعیت تحویل | `ACCESS_04_UI_MIGRATION_READY_FOR_ARCHITECT_REVIEW` |

### ACCESS-05: Integration & Final Delivery

| بند | مشخصات |
|---|---|
| هدف | یکپارچه‌سازی، اثبات امنیت و عملکرد، تحویل |
| محدوده | ادغام به ترتیب ۱ تا ۴؛ بازبینی امنیتی (بازپخش سناریوهای S1 تا S4، EPI و ممیزی‌ها)؛ `EXPLAIN ANALYZE` و بنچمارک ۱۰۰ هزار، ۵۰۰ هزار و ۱ میلیون روی داده مصنوعی در دیتابیس Dev؛ ایندکس‌های لازم؛ رگرسیون CRM و Quotation؛ بازبینی ۱۰ مورد Bypass باقی‌مانده و SQL خام quotation؛ Fast Build؛ UAT مالک |
| فایل‌ها | فقط اصلاحات ناشی از یافته‌ها؛ تعریف ایندکس با index metadata بومی |
| وابستگی | ACCESS-01 تا ACCESS-04 |
| معیار پذیرش | همه معیارهای تسک‌های ۱ تا ۴ روی Build یکپارچه؛ کوئری صفحه اول فهرست برای نقش محدود در هر سه حجم با Index Scan یا Semi-join و بدون Seq Scan روی جدول اصلی؛ UAT مالک تأییدشده |
| تست | e2e Playwright برای نقش محدود، گروهی و ارثی؛ مجموعه یکپارچه سرور؛ رگرسیون Quotation |
| حجم [تخمین] | حدود ۱۵۰ تا ۳۰۰ خط اصلاح، به‌علاوه داده بنچمارک |
| نفرساعت [تخمین] | **۲۴ تا ۳۶** |
| زمان تقویمی | ۳ تا ۴.۵ روز |
| ریسک و کنترل | ریسک: بنچمارک مسیر عمیق ضعیف باشد. کنترل: کاهش بودجه یا ایندکس ترکیبی، بدون حذف قابلیت. |
| وضعیت تحویل | `ACCESS_05_DELIVERED_PENDING_OWNER_UAT`، سپس پس از UAT: `NATIVE_ACCESS_DELIVERED` |

**موارد خارج از پنج تسک:** هیچ.

---

## ۱۴. زمان‌بندی مستدل

| معیار | مقدار [تخمین] |
|---|---|
| کد موجود قابل استفاده مجدد | حدود ۴,۰۰۰ خط (Repository، QueryBuilder، کش، Validatorها، فرم و Mutation بومی) |
| کد قابل حذف | حدود ۱,۹۵۰ خط |
| کد نیازمند اصلاح | حدود ۹۵۰ خط |
| کد جدید | حدود ۱,۹۰۰ خط محصول و حدود ۲,۹۰۰ خط تست |
| مسیر بحرانی | قرارداد (روز ۱)، ACCESS-01 (۵ تا ۶.۵ روز)، ACCESS-02 (۳ تا ۴)، ACCESS-05 (۳ تا ۴.۵) |
| اجرای ترتیبی | **۱۶۴ تا ۲۲۰ نفرساعت، یعنی ۲۱ تا ۲۸ روز کاری** |
| ۲ مجری | A: ۰۱، سپس ۰۲. B: ۰۳، سپس ۰۴. سپس ۰۵ مشترک. حدود **۱۴ تا ۱۸ روز تقویمی** |
| ۴ مجری | A: ۰۱. B: ۰۳. C: ۰۴. D: ۰۲ از روز ۳ روی API کامپایلر. سپس ۰۵. حدود **۱۰ تا ۱۳ روز تقویمی** |
| Build ضروری | **۴:** پایان ۰۱ و ۰۲ (سرور و twenty-shared)؛ پایان ۰۳ (سرور)؛ پایان ۰۴ (فرانت، GraphQL generate و SDK)؛ Fast Build نهایی ۰۵ |

**چرا کمتر از برآورد ۲۸ تا ۴۲ روز قبلی:**
1. ذخیره سیاست روی `objectPermission` بومی است، پس Mutation، کش، Manifest، Validator و Draft فرانت دوباره ساخته نمی‌شوند.
2. EPI داده زنده ندارد و مهاجرت لازم نیست.
3. یک کامپایلر جای سه موتور را می‌گیرد.
4. یک بررسی مشترک وضعیت بعدی جای ممنوعیت‌های تک‌تک را می‌گیرد.
5. ارث اشیای سیستمی از متادیتای بومی می‌آید.
6. گارد مرکزی جای اصلاح موردی حدود ۱۲۰ Bypass را می‌گیرد.

---

## ۱۵. تعیین تکلیف ایرادات ممیزی‌های قبلی

| ایراد | تسک |
|---|---|
| S1، S2، S3 و S4 | ACCESS-03 |
| وابستگی Enterprise نقش تخصیصی و ریسک fail-open billing | ACCESS-04 (پس از مهاجرت، Predicate وجود ندارد که حذفش دسترسی را باز کند) |
| سرکوب رویداد، Realtime، Webhook و Timeline | ACCESS-03 |
| ممنوعیت‌های حذف، بازیابی، Merge، Upsert، Batch و Export | ACCESS-02 |
| محدودیت Custom Object و Anchor برای هر گروه | ACCESS-01 |
| محدودیت عمق ثابت ۳ | ACCESS-01 (DAG و بودجه) |
| Workflow: fallback به Admin و Bypass | ACCESS-03 |
| نقش پیش‌فرض صفر و منع حذف نقش در حال استفاده | ACCESS-04 |
| G1: حذف وابستگی فعال | ACCESS-01 (Validator حذف فیلد) و ACCESS-04 (گارد حذف نقش) |
| بنچمارک و ایندکس | ACCESS-05 |

**تصمیم‌های باز معمار:**
1. قاعده «سازنده» در ارث پیش‌فرض اشیای سیستمی
2. نقش پیش‌فرض بدون دسترسی فقط برای کاربران جدید
3. Workflowهای موجود بدون نقش: رد اجرا تا تعیین نقش
4. لازم بودن «والد قابل‌ویرایش» برای نوشتن ارثی

**FINAL STATUS: `STOP_FOR_ARCHITECT_NATIVE_ACCESS_FINAL_PLAN_REVIEW`**
