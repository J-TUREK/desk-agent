// Moves something this Cog has learned into the set every Cog starts with.
// Usage: npm run share -- <movement|prop> <name>
import { fileURLToPath } from "node:url";
import { createLibraries } from "../server/library.ts";

const [kind = "", name = ""] = process.argv.slice(2);
const library = createLibraries(fileURLToPath(new URL("../data", import.meta.url)));
const shelf = { movement: library.moves, prop: library.props }[kind];
if (!shelf || !shelf.share(name)) {
  console.error(shelf ? `Cog hasn't learned a ${kind} called "${name}".` : "Usage: npm run share -- <movement|prop> <name>");
  process.exit(1);
}
console.log(`Every Cog will now start with the ${kind} "${name}". Anything it is made of has to be shared too: npm test checks that.`);
