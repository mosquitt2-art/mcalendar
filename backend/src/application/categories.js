import { sortCategories } from '../domain/filter-sort.js';
import { toId, validateCategoryName } from '../domain/validation.js';

/** @param {{ categories: import('./ports.js').CategoryRepository }} deps */
export function categoryUseCases({ categories }) {
  return {
    async list(userId) {
      return sortCategories(await categories.listOwned(userId))
        .map(({ id, name, isDefault }) => ({ id, name, isDefault }));
    },
    async create(userId, input) {
      const { name } = validateCategoryName(input);
      const categoryId = await categories.create(userId, name);
      console.info(`[category] 추가 userId=${userId} categoryId=${categoryId}`);
    },
    async rename(userId, categoryId, input) {
      const { name } = validateCategoryName(input);
      const id = toId(categoryId);
      await categories.rename(userId, id, name);
      console.info(`[category] 이름 변경 userId=${userId} categoryId=${id}`);
    },
    async remove(userId, categoryId) {
      const id = toId(categoryId);
      const moved = await categories.remove(userId, id);
      console.info(`[category] 삭제 userId=${userId} categoryId=${id} movedSchedules=${moved}`);
    },
  };
}
