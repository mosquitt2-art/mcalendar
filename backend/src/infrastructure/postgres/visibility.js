/** 볼 수 있는 카테고리의 조건(L-05). categories의 별칭은 c, 보는 사람의 ID는 $1이어야 한다 */
export const VISIBLE_CATEGORY = `(c.owner_id = $1 OR (NOT c.is_default AND EXISTS (
  SELECT 1 FROM share_categories sc JOIN shares sh ON sh.id = sc.share_id
  WHERE sc.category_id = c.id AND sh.subscriber_id = $1 AND sh.status = 'active')))`;
