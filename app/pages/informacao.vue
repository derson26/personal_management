<script setup lang="ts">
useHead({ title: 'Informação — Personal Management' })
</script>

<template>
  <section>
    <h1>Informação</h1>
    <p class="fraco">Sobre esta aplicação, o seu autor e o seu propósito.</p>
  </section>

  <section class="cartao">
    <h2>O que é</h2>
    <p>
      A <strong>Personal Management</strong> é uma aplicação de finanças pessoais
      <strong>offline-first</strong>: os teus dados — contas, planos, gastos, rendimentos e
      desafios — ficam guardados <strong>no teu dispositivo</strong>, nunca num servidor.
      Tudo é protegido por encriptação <code>AES-GCM</code>, e podes bloquear o acesso com
      um PIN.
    </p>
  </section>

  <section class="cartao">
    <h2>Autor</h2>
    <p>
      Esta aplicação foi criada por <strong>Derson Ussuale</strong>.
    </p>
  </section>

  <section class="cartao">
    <h2>Objetivo</h2>
    <p>
      Nasceu de uma necessidade pessoal: ajudar-me a mim próprio a organizar e a ter maior
      controlo das minhas finanças. Ao longo do caminho, percebi que esse controlo podia ser
      útil a mais gente — por isso, partilho-a com todas as pessoas interessadas em ter
      maior controlo das suas finanças pessoais.
    </p>
  </section>

  <section class="cartao">
    <h2>Privacidade</h2>
    <p>
      A tua informação é tua. Nada é enviado para fora do teu dispositivo: não há contas, nem
      rastreio, nem servidor a recolher os teus dados. É uma ferramenta simples e transparente,
      feita para devolver o controlo a quem a usa.
    </p>
  </section>
</template>
