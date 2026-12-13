# Fluyr+

**Organize seu tempo. Simplifique sua vida.**

Agenda digital em português do Brasil. A PWA reúne compromissos, tarefas, lembretes, anotações, projetos, metas, hábitos, vencimentos e planejamento, com uso local ou por conta.

## Executar

Requer Node.js 24 ou posterior com suporte a `node:sqlite` e npm.

```sh
npm ci
npm run build
npm start
```

Abra `http://localhost:3000` no computador que executa o servidor. Para desenvolvimento do frontend, mantenha o servidor na porta 3000 e use `npm run dev` em outro terminal. A compilação de produção inclui o manifesto, os ícones e o Service Worker.

A primeira execução aplica as migrações em `data/fluyr.sqlite` e gera as chaves VAPID no diretório de dados. Consulte [.env.example](.env.example) para configurar a instância. Sem SMTP e sem `PUBLIC_ORIGIN`, o cadastro é liberado apenas para desenvolvimento e prévias controladas. Com `PUBLIC_ORIGIN`, o cadastro por senha exige SMTP e confirmação.

## Documentação

- [Manual de uso e instalação](docs/manual.md)
- [Arquitetura, operação, backup e custos](docs/operacao.md)
- [Relatório de testes e estado da entrega](docs/validacao.md)
