import { MongoConnection } from "../../infrastructure/database/mongo/mongo.connection";
import { MongoCategoryRepository } from "../../infrastructure/database/repositories/mongo-category.repository";
import { SearchCategoriesUseCase } from "../../application/use-cases/search-categories.use-case";
import { CreateCategoryUseCase } from "../../application/use-cases/create-category.use-case";
import { CategoryController } from "../http/controllers/category.controller";

/** Temas de las sopas: buscador y alta de temas nuevos desde el editor. */
export function createCategoryContainer(mongo: MongoConnection) {
  const repository = new MongoCategoryRepository(mongo);
  return {
    categoryController: new CategoryController(
      new SearchCategoriesUseCase(repository),
      new CreateCategoryUseCase(repository)
    ),
  };
}
