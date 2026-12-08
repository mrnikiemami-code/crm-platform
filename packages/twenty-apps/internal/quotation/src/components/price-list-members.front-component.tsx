import { defineFrontComponent } from 'twenty-sdk/define';
import { PriceListMembers } from 'src/components/price-list-members';
import { PRICE_LIST_MEMBERS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER } from 'src/constants/universal-identifiers';

export default defineFrontComponent({
  universalIdentifier: PRICE_LIST_MEMBERS_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
  name: 'price-list-members',
  description: 'مدیریت قیمت کالاها و خدمات در فهرست انتخاب‌شده',
  component: PriceListMembers,
});
