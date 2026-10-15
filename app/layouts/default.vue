<template>
  <div class="aplicacao">
    <header class="cabecalho">
      <div class="cabecalho__marca">
        <strong>Personal Management</strong>
        <span>Gestão financeira pessoal</span>
      </div>
    </header>

    <main class="conteudo">
      <slot />
    </main>

    <NavApp />
  </div>
</template>
