# AI OFFICE

Um escritório visual onde os agentes de IA (Claude Code, Codex, modelos por API) são os funcionários e você é o chefe:
você dá as tarefas, acompanha cada um trabalhando, recebe o relatório e decide o que sai para o cliente.

## O que tem aqui

| Pasta | O que é |
| --- | --- |
| `AionUi/` | o aplicativo (Electron). A tela do escritório está em `packages/desktop/src/renderer/pages/office/` |
| `AionCore/` | o servidor local em Rust |
| `launcher/` | o `AI OFFICE.exe` que abre o aplicativo |

## O que o escritório faz

- Cada funcionário é um agente, com nome, função, modelo, personalidade, mesa e computador próprios.
- Você clica nele para dar tarefa, ou liga a ele uma conversa que já existe, com o histórico.
- Trabalhando, ele senta na mesa; sem tarefa, vai para a sala de descanso ou a copa e joga ping-pong.
- Cada tarefa termina em um relatório, e os dados ficam salvos em `Documentos\AI OFFICE`.
- Clicando no seu personagem: aprovações pendentes, um resumo por funcionário e o gasto de tokens.
- Sala de reunião para decisões que precisam de mais de um agente.
- No modo "Só o importante", pede aprovação antes de enviar mensagens, apagar ou publicar, e nas escolhas.
  A regra lê o comando pedido, não o conteúdo de um arquivo de script.
## Como rodar (Windows)

Precisa de Node 22, [Bun](https://bun.sh) e [Rust](https://rustup.rs).

```powershell
cd AionCore
cargo build --release

cd ..\AionUi
bun install
$env:NODE_OPTIONS = "--max-old-space-size=4096"
bunx electron-vite build --config packages/desktop/electron.vite.config.ts
Remove-Item Env:NODE_OPTIONS

cd ..
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /target:winexe /r:System.Windows.Forms.dll "/out:AI OFFICE.exe" launcher\AiOfficeLauncher.cs
```

Depois é só abrir o `AI OFFICE.exe`. Cada agente usa o login que já existe no computador; nenhuma senha ou chave fica neste repositório.

## Créditos e licença

Este projeto é baseado em [AionUi](https://github.com/iOfficeAI/AionUi) e [AionCore](https://github.com/iOfficeAI/AionCore), da iOfficeAI,
sob licença Apache-2.0 (arquivos `LICENSE` em cada pasta).

Alterações do AI OFFICE: a tela "Escritório" e os serviços que ela usa (no `AionUi`), retomada de conversas do Claude Code e
importação do histórico (no `AionCore`). Os GIFs de divulgação do projeto original foram retirados para o repositório ficar menor.
