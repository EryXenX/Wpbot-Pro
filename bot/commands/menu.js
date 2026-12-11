import help from "./help.js";

export default {
  config: {
    name: "menu",
    aliases: ["commands"],
    category: "general",
    description: "Bot menu / all commands",
    usage: "menu",
    role: 0,
  },
  run: (ctx) => help.run({ ...ctx, args: [] }),
};
