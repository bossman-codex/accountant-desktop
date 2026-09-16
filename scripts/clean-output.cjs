// Clean only the named compiler output inside this project, never a junction
// or a path outside the desktop root.
const fs = require("node:fs");
const path = require("node:path");
const root = fs.realpathSync(path.join(__dirname, ".."));
const name = process.argv[2];
if (!["dist", ".artifacts"].includes(name))
  throw new Error("Unknown build output");
const target = path.resolve(root, name);
if (path.dirname(target) !== root)
  throw new Error("Output escaped desktop root");
if (fs.existsSync(target)) {
  if (
    fs.lstatSync(target).isSymbolicLink() ||
    fs.realpathSync(target) !== target
  )
    throw new Error("Refusing to clean redirected build output");
  fs.rmSync(target, { recursive: true, force: true });
}
