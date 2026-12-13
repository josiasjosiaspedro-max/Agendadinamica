import { expect, test } from '@playwright/test'

async function addTask(page,title) {
  await page.getByRole('button',{name:'Adicionar tarefa',exact:true}).click()
  await page.getByRole('textbox',{name:'Título'}).fill(title)
  await page.getByRole('button',{name:'Salvar',exact:true}).click()
}
async function authenticate(page,mode,email) {
  await page.getByRole('button',{name:'Minha conta',exact:true}).first().click()
  if(mode==='register') {
    await page.getByRole('button',{name:'Criar conta',exact:true}).click()
    await page.getByRole('textbox',{name:'Nome',exact:true}).fill('Pessoa de Teste')
  }
  await page.getByRole('textbox',{name:'E-mail',exact:true}).fill(email)
  await page.getByLabel('Senha',{exact:true}).fill('exemplo-seguro-123')
  await page.getByRole('button',{name:mode==='register' ? 'Criar conta' : 'Entrar',exact:true}).click()
  await expect(page.getByRole('status').filter({hasText:'Você entrou na sua conta'})).toBeVisible()
}
test('Meu dia se adapta a celular, iPad vertical/horizontal e computador',async({page})=>{
  for (const [width,height] of [[320,740],[390,844],[768,1024],[1024,768],[1440,1000]]) {
    await page.setViewportSize({width,height})
    await page.goto('/')
    await expect(page.getByRole('heading',{name:'Meu dia',exact:true})).toBeVisible()
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const navigation=width<=720 ? page.getByRole('navigation',{name:'Navegação móvel'}) : page.getByRole('navigation',{name:'Menu principal'})
    await expect(navigation).toBeVisible()
    await navigation.getByRole('button',{name:'Agenda',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Agenda',exact:true})).toBeVisible()
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
test('cria tarefas e compromissos, identifica conflitos, conclui, pesquisa e alterna tema',async({page})=>{
  await page.goto('/')
  await addTask(page,'Organizar documentos')
  await expect(page.getByRole('button',{name:'Concluir Organizar documentos'})).toBeVisible()
  await page.getByRole('button',{name:'Concluir Organizar documentos'}).click()
  await expect(page.getByRole('button',{name:'Reabrir Organizar documentos'})).toHaveAttribute('aria-pressed','true')
  for(const [title,start,end] of [['Reunião','14:00','15:00'],['Consulta','14:30','15:30']]) {
    if(title==='Reunião') await page.getByRole('button',{name:'Adicionar compromisso'}).click()
    else {await page.getByRole('button',{name:'Novo item',exact:true}).click();await page.getByRole('button',{name:'Compromisso',exact:true}).click()}
    await page.getByLabel('Título',{exact:true}).fill(title)
    await page.getByLabel('Início',{exact:true}).fill(start)
    await page.getByLabel('Término',{exact:true}).fill(end)
    await page.getByRole('button',{name:'Salvar',exact:true}).click()
    if (title==='Consulta') {
      await expect(page.getByRole('alert')).toContainText('Conflito de horário com Reunião')
      await page.getByRole('button',{name:'Salvar mesmo assim'}).click()
    }
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox',{name:'Pesquisa global'}).fill('consulta')
  await page.getByRole('dialog').getByRole('button',{name:/Consulta Compromisso/}).click()
  await expect(page.getByLabel('Título',{exact:true})).toHaveValue('Consulta')
  await page.getByRole('button',{name:'Fechar',exact:true}).click()
  await page.getByRole('button',{name:'Personalizar',exact:true}).click()
  await page.getByRole('combobox',{name:'Tema',exact:true}).selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
})
test('duas sessões sincronizam após edição offline e preservam login e dados ao reabrir',async({browser,page})=>{
  const email='teste-'+Date.now()+'@example.test'
  await page.goto('/')
  await authenticate(page,'register',email)
  await page.evaluate(()=>navigator.serviceWorker.ready)
  const context=await browser.newContext({viewport:{width:820,height:1180}})
  const second=await context.newPage()
  await second.goto('http://localhost:3144/')
  await authenticate(second,'login',email)
  await page.context().setOffline(true)
  await addTask(page,'Pendente em modo offline')
  await page.reload()
  await expect(page.getByRole('button',{name:'Concluir Pendente em modo offline'})).toBeVisible()
  await expect(second.getByRole('button',{name:'Concluir Pendente em modo offline'})).toHaveCount(0)
  await page.context().setOffline(false)
  await expect(second.getByRole('button',{name:'Concluir Pendente em modo offline'})).toBeVisible({timeout:17000})
  await second.getByRole('button',{name:'Concluir Pendente em modo offline'}).click()
  await expect(page.getByRole('button',{name:'Reabrir Pendente em modo offline'})).toBeVisible({timeout:17000})
  await second.reload()
  await expect(second.getByRole('button',{name:'Reabrir Pendente em modo offline'})).toBeVisible()
  await context.close()
})

test('assistente propõe data e horário em português e pede revisão',async({page})=>{
  await page.goto('/')
  await page.getByRole('button',{name:'Assistente',exact:true}).click()
  await page.getByLabel('Seu comando').fill('Agende uma reunião amanhã às 15h.')
  await page.getByRole('button',{name:'Interpretar'}).click()
  await expect(page.getByRole('heading',{name:'Revisar antes de salvar'})).toBeVisible()
  await expect(page.getByText(/Compromisso · .*15:00/)).toBeVisible()
  await page.getByRole('button',{name:'Revisar e salvar'}).click()
  await expect(page.getByLabel('Início',{exact:true})).toHaveValue('15:00')
  await expect(page.getByLabel('Título',{exact:true})).toHaveValue('uma reunião')
})
