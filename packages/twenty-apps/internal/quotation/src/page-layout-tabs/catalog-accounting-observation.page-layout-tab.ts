import { definePageLayoutTab, PageLayoutTabLayoutMode } from 'twenty-sdk/define';

// The server derives this existing native layout identifier via
// uuidv5('pageLayout:b8f829cd-59da-547a-85d8-5fde66aa4bfe:RECORD_PAGE', applicationId).
// Extend the native record instead of replacing its fields or edit behavior.
export default definePageLayoutTab({
  universalIdentifier: '13601d5c-7f8f-5fcc-acbb-60184c00126d',
  pageLayoutUniversalIdentifier: '51298bdf-6b97-54c9-9d89-077a87637537',
  title: 'اطلاعات حسابداری',
  position: 90,
  icon: 'IconPlugConnected',
  layoutMode: PageLayoutTabLayoutMode.VERTICAL_LIST,
  widgets: [{
    universalIdentifier: '2e8b4750-2906-5527-a288-04492c3a60d8',
    title: 'اطلاعات حسابداری',
    type: 'FRONT_COMPONENT',
    configuration: { configurationType: 'FRONT_COMPONENT', frontComponentUniversalIdentifier: '7b5a2faa-c658-51eb-b5ec-447f9b48d03c' },
  }],
});
