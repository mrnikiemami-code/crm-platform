export const APPLICATION_UNIVERSAL_IDENTIFIER =
  '768bca20-0b81-4d33-a624-0a894a193ffd';

export const DEFAULT_FUNCTION_ROLE_UNIVERSAL_IDENTIFIER =
  'a7517c4b-7257-409f-9bfd-b15817bdc623';

// Communication object
export const COMMUNICATION_OBJECT_UNIVERSAL_IDENTIFIER =
  '0f30ffdc-a032-4740-95a6-7d0059d49383';
export const COMMUNICATION_NAME_FIELD_UNIVERSAL_IDENTIFIER =
  'a40daf91-e20e-4385-a80f-0cff1176590f';
export const COMMUNICATION_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER =
  'd61fe7c4-ee50-4109-aeab-847db46c2655';
export const COMMUNICATION_BODY_FIELD_UNIVERSAL_IDENTIFIER =
  '532057f8-9d4c-4272-8409-d9fd7bdc08a4';
export const COMMUNICATION_SUBJECT_FIELD_UNIVERSAL_IDENTIFIER =
  '9843a84f-233a-43c6-91cc-b876f65f20ba';
export const COMMUNICATION_STATUS_FIELD_UNIVERSAL_IDENTIFIER =
  '4c09f95d-33cf-45a6-8e2e-8e041bea4970';
export const COMMUNICATION_DIRECTION_FIELD_UNIVERSAL_IDENTIFIER =
  'da100a12-5d65-413d-a596-84ed50156b55';
export const COMMUNICATION_PROVIDER_ID_FIELD_UNIVERSAL_IDENTIFIER =
  '3f2a5b7c-4d61-4e8f-9a0b-1c2d3e4f5a6b';
export const COMMUNICATION_RECIPIENT_FIELD_UNIVERSAL_IDENTIFIER =
  '4a3b6c8d-5e72-4f90-ab1c-2d3e4f5a6b7c';
export const COMMUNICATION_PROVIDER_MESSAGE_ID_FIELD_UNIVERSAL_IDENTIFIER =
  '2e1e1f29-ab30-494a-94f6-3134c4055a4b';
export const COMMUNICATION_FAILURE_REASON_FIELD_UNIVERSAL_IDENTIFIER =
  '30497b41-8ce9-4b3a-b5c0-fbc039ad004a';
export const COMMUNICATION_QUEUED_AT_FIELD_UNIVERSAL_IDENTIFIER =
  '17ee55b4-689b-4f3f-ae4d-0433fefc5dd5';
export const COMMUNICATION_SENT_AT_FIELD_UNIVERSAL_IDENTIFIER =
  '082db93b-888b-49c0-b8e3-54dba0475716';
export const COMMUNICATION_DELIVERED_AT_FIELD_UNIVERSAL_IDENTIFIER =
  '5e7822ca-2627-4693-9a21-38479e871ed1';
// Which record the message was composed from, when not the recipient Person.
export const COMMUNICATION_SOURCE_RECORD_ID_FIELD_UNIVERSAL_IDENTIFIER =
  'c4a91d6e-3f27-4b58-9e02-7d5a1c8b6f30';

// Relations
export const COMMUNICATION_TARGET_PERSON_FIELD_UNIVERSAL_IDENTIFIER =
  'b1bfd4a2-4e12-4846-b4c6-61caad242e84';
export const COMMUNICATIONS_ON_PERSON_FIELD_UNIVERSAL_IDENTIFIER =
  '2de2c209-e3a6-4f94-9122-f0f75625164f';
export const COMMUNICATION_SENDER_FIELD_UNIVERSAL_IDENTIFIER =
  '91cd4527-f4d3-427b-86ab-9b0c6b8a61f0';
export const COMMUNICATIONS_ON_WORKSPACE_MEMBER_FIELD_UNIVERSAL_IDENTIFIER =
  'a8d62781-7a33-40ae-a899-e56748579788';

// Send-message vertical slice (W5)
export const SEND_MESSAGE_COMMAND_MENU_ITEM_UNIVERSAL_IDENTIFIER =
  'b7c1e3d5-2f48-4a69-8b0c-1d2e3f4a5b6c';
export const SEND_MESSAGE_COMPOSER_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER =
  'c8d2f4e6-3a59-4b70-9c1d-2e3f4a5b6c7d';
export const SEND_PERSON_COMMUNICATION_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  'd9e3a5f7-4b60-4c81-ad2e-3f4a5b6c7d8e';
export const LIST_PERSON_PHONE_OPTIONS_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  'ea4b6c81-5c71-4d92-be3f-4a5b6c7d8e9f';

// Timeline integration (W6)
export const COMMUNICATION_TIMELINE_ACTIVITY_TYPE_UNIVERSAL_IDENTIFIER =
  'a093b325-527d-4282-a0c9-9921745de0e2';export const COMMUNICATION_TIMELINE_RENDERER_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER =
  '762996db-f9e9-4781-8a88-3820b2943689';
export const ON_COMMUNICATION_CREATED_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  'ca2d8874-c451-4d79-84a1-b0b807ea8f88';

// Records discoverability (W13). A manifest view is always an ADDITIONAL view
// (the engine reserves the default views), and a navigation item exposes the
// object in the sidebar so a recorded communication is findable without the
// Person record. The object is NOT creatable/editable through the generic UI
// (`isUICreatable: false`), so this view is read-only history.
export const COMMUNICATIONS_VIEW_UNIVERSAL_IDENTIFIER =
  'b5c2f7a8-6d31-4e90-8a2b-7c1d9e3f4a50';
export const COMMUNICATIONS_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER =
  'c6d3a8b9-7e42-4fa1-9b3c-8d2e0f4a5b61';

// Workflow action (W7)
export const SEND_COMMUNICATION_WORKFLOW_ACTION_UNIVERSAL_IDENTIFIER =
  'e55f7b79-cf61-45b4-a1c4-259fa7089b28';

// Workflow-triggered template SMS (CRM-126)
// A distinct function from the disabled generic action above: this one selects a
// SAVED template and resolves the recipient from the record, so it is the only
// workflow entry point allowed to send.
export const SEND_TEMPLATE_WORKFLOW_ACTION_UNIVERSAL_IDENTIFIER =
  '9a4e17c2-6b38-4d05-8f27-3c1d5e8a7b94';

// Workspace-level authorization switch for UNATTENDED workflow sending. Only a
// caller with the platform APPLICATIONS settings permission can write it.
export const WORKFLOW_SMS_SENDING_VARIABLE_UNIVERSAL_IDENTIFIER =
  'b7f2d940-1c58-4e93-a6bd-05e7c4f19a28';

// Workspace application variables (W9-R2)
// Provider credentials, sender identities and default-provider selection are
// workspace-owned: they are declared as native `applicationVariables`, which the
// platform materialises per workspace, encrypts per workspace, and exposes to
// logic functions through the workspace-scoped execution context. Each variable
// needs a stable universal identifier; these are generated once and must never
// change, because a changed identifier is treated as a different variable.
export const COMMUNICATION_PROVIDER_VARIABLE_UNIVERSAL_IDENTIFIER =
  '477dc6e2-ddfb-4e72-9e67-cc87d240f160';
export const KAVENEGAR_ENDPOINT_VARIABLE_UNIVERSAL_IDENTIFIER =
  '3d567260-3825-4faa-ae86-280e02b0e32d';
export const KAVENEGAR_API_KEY_VARIABLE_UNIVERSAL_IDENTIFIER =
  '076e58cb-5ab7-409c-8253-4afcc8ef0de2';
export const KAVENEGAR_SENDER_VARIABLE_UNIVERSAL_IDENTIFIER =
  '4db6a8af-2612-4465-acae-f15b8e3da085';
export const RAZPAYAMAK_USERNAME_VARIABLE_UNIVERSAL_IDENTIFIER =
  'bb7d473c-e4ba-4440-92bc-24ce5709d374';
export const RAZPAYAMAK_API_KEY_VARIABLE_UNIVERSAL_IDENTIFIER =
  'ac7a5ffa-4a4f-4c7a-a092-5504319f0bdc';
export const RAZPAYAMAK_SENDER_VARIABLE_UNIVERSAL_IDENTIFIER =
  'da25b771-9e4e-4d2f-8fb3-0f5e6e40e79f';
export const BALE_BOT_TOKEN_VARIABLE_UNIVERSAL_IDENTIFIER =
  '0b58f284-8c65-54d4-834b-58590dcf4a07';
export const SEND_OUTBOUND_MESSAGE_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  '532d18b9-5499-5fe7-a602-f527dd8361c2';
// NOTE (W16-R1): the W16 `RAZPAYAMAK_ENDPOINT` variable was REMOVED. The
// production send endpoint is fixed by the official document, so a workspace
// can never redirect the ApiKey to an arbitrary URL. Its former universal
// identifier is not reused.
export const SEND_SETTINGS_TEST_SMS_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  '5b2e9c14-7d38-4a6f-9c02-8e1f3a5b7d90';
export const CHECK_SETTINGS_TEST_SMS_DELIVERY_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  '6c3fa825-8e49-4b70-ad13-9f2a4b6c8e01';

// Message templates (W15-A)
// A workspace-owned, hand-authored message template. It is a native app object
// (no parallel storage): created/edited/selected through the app's own object
// and permissions, exactly like the Communication object. The template holds
// only the body text with `@variable` placeholders; recipient data is NEVER
// stored on the template, and evaluation happens server-side at preview time.
export const MESSAGE_TEMPLATE_OBJECT_UNIVERSAL_IDENTIFIER =
  '96ca95ed-5b34-41be-9b11-12dbca202a39';
export const MESSAGE_TEMPLATE_TITLE_FIELD_UNIVERSAL_IDENTIFIER =
  'f9a8126d-f459-43d1-86e1-20214d8685e9';
export const MESSAGE_TEMPLATE_BODY_FIELD_UNIVERSAL_IDENTIFIER =
  '26d00981-f355-4b9a-8d36-6cea6dc0c370';
export const MESSAGE_TEMPLATE_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER =
  '4d4075b4-48bd-46f4-8d79-7305a770519f';
export const MESSAGE_TEMPLATES_VIEW_UNIVERSAL_IDENTIFIER =
  'f6d4d1ff-adea-420f-aa1c-97e5d14663b1';
// The engine's system `updatedAt` column on this app object.
//
// System field universal identifiers are DERIVED from the owning application,
// the object and the field name, so this value is not arbitrary: it was read
// back from this workspace's own metadata and matches the derivation. It is
// needed because a manifest view may only reference a field by universal
// identifier, and «آخرین ویرایش» is a system column rather than an app field.
export const MESSAGE_TEMPLATE_UPDATED_AT_FIELD_UNIVERSAL_IDENTIFIER =
  'a4ceaacc-00b2-5283-96b5-d8b2b5705461';

// The sidebar entry for «الگوهای پیامک».
//
// It is a VIEW item pointing at the app's own `messageTemplate` TABLE view, so
// the sidebar opens the PLATFORM's native list: native columns, native search,
// filter, sort, and the native record create/edit/delete flow. The label comes
// from the view's own name (`view.name` in the app catalog), which is why no
// `name` is declared here.
//
// This replaces the PAGE_LAYOUT item that opened the bespoke studio. The
// platform cannot change an existing navigation item's TYPE, so the studio item
// is retired by dropping it from the manifest and this new item is added.
// The row-selection command that opens the selected template in the app editor.
// It gives the list an explicit, named Edit entry through the platform's own
// command bar, because the native table has no per-row action button here.
export const EDIT_TEMPLATE_COMMAND_MENU_ITEM_UNIVERSAL_IDENTIFIER =
  '9c1d3e5f-7a2b-4c8d-9e10-3f5a7b9c1d20';
export const EDIT_TEMPLATE_EDITOR_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER =
  'ad2e4f60-8b3c-4d9e-af21-4a6b8c0d2e31';

// Fresh UUID — sync cannot change TYPE (VIEW → OBJECT) on an existing row.
export const MESSAGE_TEMPLATES_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER =
  '79ac4844-fb10-4a1a-bede-4fdb2733ec0d';
export const RETIRED_MESSAGE_TEMPLATES_NATIVE_VIEW_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER =
  'b7e2a4d0-9c31-4f58-8d26-4a1b7e5c9f03';

// View-field identifiers for the two columns that changed when the native list
// replaced the bespoke studio table.
//
// A view field's TARGET FIELD is treated as its identity, so a manifest revision
// may not repoint an existing row: the sync creates the new row and removes the
// one that is no longer declared. These are therefore NEW identifiers, not the
// retired title/channel/body ones.
export const MESSAGE_TEMPLATE_TARGET_OBJECT_VIEW_FIELD_UNIVERSAL_IDENTIFIER =
  '2a5f8c41-6d3b-4e79-8c52-1f7a9d0b3e64';
export const MESSAGE_TEMPLATE_UPDATED_AT_VIEW_FIELD_UNIVERSAL_IDENTIFIER =
  '3b6d9e52-7e4c-4f8a-9d63-2a8b0e1c4f75';

// Template management surface (W17)
// A sidebar entry NEXT TO «ارتباطات» pointing at the workspace's template
// surface, so a workspace can find and manage its templates. It reuses the SAME
// `messageTemplate` object the composer picker reads — no parallel storage and
// no second table.
//
// W18-A: the entry is now a dedicated PAGE_LAYOUT item pointing at the SMS
// Template Studio. The platform's manifest sync CANNOT change an existing
// navigation item's TYPE, so the W17-R1 OBJECT item is retired by dropping it
// from the manifest and a NEW item is added. This is the only metadata removal
// in W18-A.
export const SMS_TEMPLATE_STUDIO_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER =
  'e3b7f5c9-4d82-4a63-9b74-2f6c8e0a1d15';
// RETIRED in W18-A (W17-R1's OBJECT item). Kept here only so the recovery
// document and tests can name what was removed; nothing declares it any more, so
// the platform's `inferDeletionFromMissingEntities` sync deletes that one row.
export const RETIRED_MESSAGE_TEMPLATES_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER =
  'd2a6e4b8-3c71-4f52-9a83-1e5b7d9f2a04';
// RETIRED in W17-R1 (W17's VIEW item), listed for provenance only.
export const RETIRED_MESSAGE_TEMPLATES_VIEW_NAVIGATION_MENU_ITEM_UNIVERSAL_IDENTIFIER =
  'a1f5c9d2-3b64-4e70-9c81-2d4f6a8b0c13';

// SMS Template Studio (W18-A)
// An app-owned STANDALONE_PAGE whose single FRONT_COMPONENT is the studio: the
// template list plus the RTL editor plus the authorized-field panel. It reads
// and writes the SAME native `messageTemplate` object.
export const SMS_TEMPLATE_STUDIO_PAGE_LAYOUT_UNIVERSAL_IDENTIFIER =
  'f4c8a6da-5e93-4b74-8c85-3a7d9f1b2e26';
export const SMS_TEMPLATE_STUDIO_PAGE_LAYOUT_TAB_UNIVERSAL_IDENTIFIER =
  'a5d9b7eb-6f04-4c85-9d96-4b8e0a2c3f37';
export const SMS_TEMPLATE_STUDIO_PAGE_LAYOUT_WIDGET_UNIVERSAL_IDENTIFIER =
  'b6ead8fc-7015-4d96-8ea7-5c9f1b3d4048';
export const SMS_TEMPLATE_STUDIO_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER =
  'c7fbe90d-8126-4ea7-9fb8-6da02c4e5159';
// The studio's list/create/update/delete route. It works on the native
// `messageTemplate` object through the workspace-scoped `CoreApiClient`.
export const TEMPLATE_STUDIO_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  'd80cfa1e-9237-4fb8-a0c9-7eb13d5f626a';
// The optional target-entity field. `PERSON` is the only value today, and an
// existing template without a value is treated as `PERSON` (no migration).
export const MESSAGE_TEMPLATE_TARGET_OBJECT_FIELD_UNIVERSAL_IDENTIFIER =
  'e91d0b2f-a348-40c9-b1da-8fc24e60737b';
// The template's SOURCE model, stored as stable metadata identifiers.
//
// `sourceObjectName` holds the source object's `nameSingular` and
// `recipientRelation` the name of the relation field ON that object that
// resolves to exactly one Person. Both are nullable: every template that already
// exists has neither, and is read as Person — a read-time default, never a write
// migration. `targetObject` stays as the legacy marker so the list's
// «موجودیت منبع» column keeps showing «اشخاص» for those rows.
export const MESSAGE_TEMPLATE_SOURCE_OBJECT_NAME_FIELD_UNIVERSAL_IDENTIFIER =
  '4c7e1f83-5a6d-4b92-8e37-9d2f0a4c6b18';
export const MESSAGE_TEMPLATE_RECIPIENT_RELATION_FIELD_UNIVERSAL_IDENTIFIER =
  '5d8f2094-6b7e-4ca3-9f48-0e3a1b5d7c29';
// The STABLE identifiers that are actually authoritative.
//
// A `nameSingular` or a field name is a HUMAN label that an operator can rename,
// so it is not an identity. The stored identity is the metadata
// `universalIdentifier` of the object and of the relation field; the runtime API
// names are resolved from metadata on every use. These are the values the editor
// writes, and the name fields above are kept only as readable, non-authoritative
// hints for diagnosis.
export const MESSAGE_TEMPLATE_SOURCE_OBJECT_UID_FIELD_UNIVERSAL_IDENTIFIER =
  '6e9031a5-7c8f-4db4-a059-1f4b2c6e8d3a';
export const MESSAGE_TEMPLATE_RECIPIENT_RELATION_UID_FIELD_UNIVERSAL_IDENTIFIER =
  '7fa142b6-8d90-4ec5-b16a-205c3d7f9e4b';
// The native record page for a template: title/body/channel fields plus the
// «متغیرهای قابل استفاده» guide rendered by a front component. A page layout is
// an ADDITIONAL layout, so the engine default remains and the app only adds its
// own tab set.
export const MESSAGE_TEMPLATE_PAGE_LAYOUT_UNIVERSAL_IDENTIFIER =
  'b2e6d0a3-4c75-4f81-ad92-3e5a7b9c1d24';
export const MESSAGE_TEMPLATE_FIELDS_PAGE_LAYOUT_TAB_UNIVERSAL_IDENTIFIER =
  'c3f7e1b4-5d86-4092-be03-4f6b8c0d2e35';
export const MESSAGE_TEMPLATE_FIELDS_PAGE_LAYOUT_WIDGET_UNIVERSAL_IDENTIFIER =
  'd408f2c5-6e97-41a3-8f14-5a7c9d1e3f46';
export const MESSAGE_TEMPLATE_BODY_PAGE_LAYOUT_TAB_UNIVERSAL_IDENTIFIER =
  'e51903d6-7fa8-42b4-9025-6b8d0e2f4057';
export const MESSAGE_TEMPLATE_BODY_PAGE_LAYOUT_WIDGET_UNIVERSAL_IDENTIFIER =
  'f62a14e7-80b9-43c5-a136-7c9e1f30516a';
export const MESSAGE_TEMPLATE_VARIABLES_PAGE_LAYOUT_TAB_UNIVERSAL_IDENTIFIER =
  'a73b2508-91ca-44d6-a247-8daf2031624b';
export const MESSAGE_TEMPLATE_VARIABLES_PAGE_LAYOUT_WIDGET_UNIVERSAL_IDENTIFIER =
  'b84c3619-a2db-45e7-8358-9eb03142735c';
// The front component that renders the «متغیرهای قابل استفاده» guide and inserts
// (or copies) a token.
export const MESSAGE_TEMPLATE_VARIABLE_GUIDE_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER =
  'c95d472a-b3ec-46f8-9469-afc14253846d';

// Bulk selection + template preview routes (W15-A). These are READ-ONLY server
// routes: they resolve the authorized recipients of a selection and produce a
// per-recipient preview. No route in W15-A sends anything.
export const LIST_BULK_RECIPIENTS_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  '80dc66a8-decc-4340-84d6-6419e64f0c66';
export const PREVIEW_TEMPLATE_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  '42ed78ee-eafc-4d57-861f-174093147c01';
export const LIST_MESSAGE_TEMPLATES_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER =
  '86f19d25-2946-4272-8baf-6d335b6217b1';

// NOTE (W9-R1): a custom settings front component was registered in W9 and has
// been RETIRED. Twenty's application settings page shows the Variables tab only
// when no custom settings tab exists
// (SettingsApplicationDetails.tsx: `!hasCustomSettingsTab`), so a custom tab
// would have HIDDEN the native variables screen that owns credentials and the
// default provider. The published SDK 2.35.0 exposes no app-side application
// variable editor, so the native Variables tab stays authoritative and no
// settings component is registered. No universal identifier is reserved here
// because nothing was ever installed with one.

export const CREATE_TEMPLATE_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER =
  '937d230a-4116-4e24-a227-2c113ec3da80';
