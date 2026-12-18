import { HttpRouter } from "../server/http.types";
import { CatalogController } from "../controllers/catalog.controller";
import { WordSearchEditorController } from "../controllers/word-search-editor.controller";

export interface WordSearchRoutesOptions {
  catalogController: CatalogController;
  editorController: WordSearchEditorController;
  authMiddleware: any;
}

export async function wordSearchRoutes(
  app: HttpRouter,
  options: WordSearchRoutesOptions
) {
  const { catalogController, editorController, authMiddleware } = options;

  // Rutas públicas
  app.get("/", catalogController.getCatalog);
  app.post("/preview", editorController.preview);
  app.get("/my", { preHandler: [authMiddleware] }, editorController.getMy);
  app.get("/:id", catalogController.getWordSearchDetail);

  // Rutas protegidas de creación y gestión (Épica 3)
  app.post("/", { preHandler: [authMiddleware] }, editorController.create);
  app.put("/:id", { preHandler: [authMiddleware] }, editorController.update);
  app.delete("/:id", { preHandler: [authMiddleware] }, editorController.delete);
}
