import help from "./help.js";

// Menu = a nicer version of help, no separate list needed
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
