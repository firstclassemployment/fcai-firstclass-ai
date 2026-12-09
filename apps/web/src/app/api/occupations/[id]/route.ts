import { prisma } from "@/lib/prisma"; import { crudItemHandlers, s } from "@/lib/crud";
export const { GET, PUT, DELETE } = crudItemHandlers({ model: prisma.occupation, entity: "Occupation", managePermission: "jobs:manage", searchFields: [], include: { jobs: true, questions: true }, pick: (b) => ({ name: s(b.name), category: s(b.category), description: s(b.description) }) });
