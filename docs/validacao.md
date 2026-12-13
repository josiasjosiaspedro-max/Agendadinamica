# Relatório de entrega e validação

Data da validação: 13/12/2026. A entrega corresponde a uma versão funcional em prévia privada. O escopo abaixo informa as funções implementadas e a cobertura que foi exercitada.

## Implementado

| Área | Funções presentes |
| --- | --- |
| PWA e interface | Identidade, manifesto, ícones, Service Worker, cache de aplicativo, tema claro/escuro/do dispositivo, fonte ampliada, navegação inferior e lateral, painel de detalhes em janela ampla, atalhos e controles para módulos. |
| Meu dia e agenda | Saudação, visão diária, linha do tempo, calendário de cinco visualizações, filtros, agendas e cores, eventos de dia inteiro, recorrência com exceções, edição de ocorrência e série, duplicação, conflitos, arrastar para outra data e ICS. |
| Organização | Tarefas, subtarefas, filtros, projetos relacionados, Kanban com quatro etapas, anotações com texto e lista de verificação, pastas, fixação e salvamento automático de notas existentes. Metas, registro de hábitos, contas a pagar e receber, parcelas, vencimentos, lista de desejos, pesquisa e histórico. |
| Assistente e relatórios | Interpretação de comandos em português por regras, sugestões de agenda e reagendamento, revisão antes de salvar, voz conforme API do navegador, CSV e impressão em PDF via navegador. |
| Conta e dados | Cadastro, autenticação, sessão persistente, revogação de sessões, troca de senha, exportação e exclusão. Confirmação e recuperação com SMTP configurado. Google OAuth e troca de calendário em dois sentidos sob demanda quando configurados. |
| Sincronização e colaboração | Banco central, cache offline, fila, deduplicação, conflitos de edição, anexos privados, convites vinculados ao e-mail, papéis e revogação. |
| Notificações | Fila persistente, Web Push com VAPID, inscrições e ativação por dispositivo, teste, antecedências configuráveis, resumos, avisos de vencimento e atraso, fuso, silêncio, central e controle de falhas. |
| Administração | Indicadores agregados e cotas internas, alertas na interface, exportação e backup online do banco e chaves. |

## Testes executados

| Verificação | Resultado |
| --- | --- |
| Build de produção | Passou. Gerou manifesto, ícones, assets locais e Service Worker versionado. |
| API, integração e testes unitários | 7 passaram. Cadastro com confirmação e recuperação por SMTP local, permanência e revogação da sessão, autorização entre contas, convites e revogação, anexos, versão de registros, idempotência, conflito, reprogramação/exclusão de avisos, ICS, conversão Google Calendar e cálculo das antecedências. |
| Chromium automatizado | 4 passaram. Meu dia e agenda em 320, 390, 768, 1024 e 1440 px, incluindo retrato e paisagem simulados. Criação e conclusão, conflito, pesquisa por teclado, modo escuro, duas sessões independentes com edição offline, reabertura da PWA e sincronização nas duas direções, interpretação de horário com revisão. |
| Prévia | HTTP 200 do serviço local e do manifesto. Capturas a 1440 × 1000 e 390 × 844 sem erro JavaScript na abertura. |
| Backup | O comando de backup gerou cópia SQLite e chaves do ambiente. A cópia retornou `ok` em `PRAGMA quick_check`. |

Comandos reproduzíveis:

```sh
npm ci
npm run build
npm test
npx playwright install chromium
npm run test:browser
```

Para usar Chromium já instalado, defina `CHROMIUM_PATH` para o executável. Os testes de integração usam servidor e SMTP em loopback e bancos temporários. A cobertura de lembretes verifica regras, persistência do agendamento, reprogramação e cancelamento. O SMTP de teste capturou mensagens localmente.

## Consumo medido

Na aferição, o banco da prévia usava 172 KiB em páginas do SQLite, com 0 contas, 0 registros de agenda, 0 inscrições push, 0 tentativas de envio e 0 anexos. A medição exclui WAL, backups e dependências.

## Limites observados e validação pendente

- A entrega usa Node.js e SQLite. PostgreSQL, RLS e Supabase dedicados permanecem pendentes. A autorização da implementação presente é verificada na API.
- A implantação privada está vinculada ao ambiente de desenvolvimento. Não há URL oficial pública nem compromisso de execução contínua. A conexão GitHub recusou a criação do repositório privado com HTTP 403. O projeto está versionado localmente e disponível como ZIP.
- Brevo, OAuth Google e Web Push ao vivo exigem credenciais ou ambiente apropriado. Google Agenda foi exercitado nos testes de conversão de dados. A conexão ao provedor, a recuperação por um remetente real, o recebimento push no sistema, envios simultâneos a múltiplos aparelhos, a instalação física e o uso em Safari do iPhone/iPad ou Chrome Android ainda exigem validação. Emulação de viewport não reproduz teclado virtual, notificações do sistema ou instalação nativa.
- Login Apple, biometria, OCR, escrita à mão e um fluxo completo de formatação de anotações ainda não estão implementados. A integração Google exige ação manual e tem limites de volume e recorrência. Apple e Outlook podem trocar arquivos ICS.
- A personalização disponível cobre idioma fixo pt-BR, formato de 24 h, fuso, visibilidade de módulos e controles das seções principais. O quadro usa etapas fixas. A paginação integral do conjunto base de registros, compressão de mídia, gestão administrativa detalhada de usuários, análise de acessibilidade assistiva e auditoria de produção são trabalhos pendentes.
- O assistente é baseado em regras. A voz depende da implementação do navegador, que pode processar o áudio fora do dispositivo. Não usa API paga de IA.
- Nenhum serviço pago foi contratado. Custos adicionais contratados neste trabalho são R$ 0,00/mês e R$ 0,00/ano. [Cotas, riscos e opções de hospedagem](operacao.md).
