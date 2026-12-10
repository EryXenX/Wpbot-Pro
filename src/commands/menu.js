import help from "./help.js";

// Menu = help-এরই সুন্দর version, আলাদা করে list বানানো লাগে না
export default {
  config: {
    name: "menu",
    aliases: ["commands"],
    category: "general",
    description: "Bot-এর menu / সব command",
    usage: "menu",
    role: 0,
  },
  run: (ctx) => help.run({ ...ctx, args: [] }),
};
