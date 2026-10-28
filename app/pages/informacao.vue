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
    <h2>Contactos</h2>
    <ul class="fraco" style="padding-left: 1.1rem; margin: 0">
      <li>Email: <a href="mailto:ussuale26@gmail.com">ussuale26@gmail.com</a></li>
      <li>Facebook: Derson Aly Ussuale</li>
      <li>Instagram: Derson Aly Ussuale</li>
    </ul>
  </section>

  <section class="cartao">
    <h2>Objetivo</h2>
    <p>
      Nasceu de uma necessidade pessoal: ajudar-me a mim próprio a organizar e a ter maior
      controlo das minhas finanças. Ao longo do caminho, percebi que esse controlo podia ser
      útil a mais gente — por isso, partilho-a com todas as pessoas interessadas em ter
      maior controlo das suas finanças pessoais.
    </p>
    <p>
      Um desses objetivos é o <strong>FIRE</strong> (<em>Financial Independence, Retire
      Early</em>): um movimento cultural muito popular cujo objetivo é acumular património
      agressivamente para atingir a independência financeira e a reforma antecipada.
    </p>
  </section>

  <section class="cartao">
    <h2>Privacidade</h2>
    <p>
      <strong>Esta aplicação não utiliza cookies nem recolhe dados pessoais.</strong>
    </p>
    <p>
      Não há contas, rastreio nem publicidade: toda a tua informação fica guardada
      no <strong>teu dispositivo</strong>, protegida por encriptação
      <code>AES-GCM</code>. Se emparelhares dispositivos, a sincronização passa por
      uma base central cifrada em repouso. Podes apagar tudo a qualquer momento
      através da página de Backup.
    </p>
  </section>

  <section class="cartao">
    <h2>Termos de utilização</h2>
    <p>
      A <strong>Personal Management</strong> é fornecida «tal como está», sem garantias. É
      uma ferramenta de apoio à gestão das tuas finanças pessoais — não é um serviço de
      aconselhamento financeiro.
    </p>
    <p>
      És responsável por guardar a tua chave mestre e por manter o acesso aos teus dados.
      Como a informação fica apenas no teu dispositivo, recomendamos que faças cópias de
      segurança regulares através da página de Backup.
    </p>
  </section>

  <footer class="fraco" style="margin-top: 1.5rem; text-align: center; font-size: 0.9rem">
    © 2026 Derson Ussuale · Personal Management v0.1.0
  </footer>
</template>
