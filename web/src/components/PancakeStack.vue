<script lang="ts">
// Shared by every mount: the build animation plays on the first visit only.
let hasBuilt = false
</script>

<script setup lang="ts">
// Pancake stack with a face, drawn in the brand's illustration style: uneven Midnight
// lines, flat fills, fruit as garnish. It builds itself once when the page loads.
const build = !hasBuilt
hasBuilt = true

const layers = [
  { y: 146, r: 82, delay: 0 },
  { y: 124, r: 78, delay: 0.14 },
  { y: 102, r: 74, delay: 0.28 },
]
const THICK = 18
const RY = 12
</script>

<template>
  <svg class="stack" :data-build="build || undefined" viewBox="0 0 240 200" role="img" aria-label="A smiling stack of pancakes with butter and syrup">
    <!-- plate -->
    <g class="plate">
      <ellipse cx="120" cy="176" rx="104" ry="15" class="fill-surface stroke-paragraph" stroke-width="2.5" />
      <ellipse cx="120" cy="174" rx="78" ry="9" fill="none" class="stroke-corners" stroke-width="2" />
    </g>

    <!-- pancakes, bottom to top -->
    <g v-for="(l, i) in layers" :key="i" class="layer" :style="{ animationDelay: `${l.delay}s` }">
      <path
        :d="`M${120 - l.r} ${l.y} v${THICK} a${l.r} ${RY} 0 0 0 ${2 * l.r} 0 v-${THICK}`"
        class="fill-golden-deep stroke-paragraph"
        stroke-width="2.5"
        stroke-linejoin="round"
      />
      <ellipse cx="120" :cy="l.y" :rx="l.r" :ry="RY" class="fill-golden stroke-paragraph" stroke-width="2.5" />
    </g>

    <!-- face on the top pancake -->
    <g class="face">
      <g class="eyes">
        <ellipse cx="107" cy="121" rx="3" ry="3.4" class="fill-paragraph" />
        <ellipse cx="133" cy="121" rx="3" ry="3.4" class="fill-paragraph" />
      </g>
      <path d="M113 126.5 q7 5.5 14 0" fill="none" class="stroke-paragraph" stroke-width="2.4" stroke-linecap="round" />
      <ellipse cx="96" cy="126" rx="5" ry="2.6" class="fill-strawberry" opacity="0.45" />
      <ellipse cx="144" cy="126" rx="5" ry="2.6" class="fill-strawberry" opacity="0.45" />
    </g>

    <!-- syrup: a puddle on top that runs over the edge -->
    <path
      class="syrup fill-syrup stroke-paragraph"
      stroke-width="2.2"
      stroke-linejoin="round"
      d="M78 101 C78 91 162 91 162 101 C162 105 160 107 158 109 L158 121 a4.5 4.5 0 0 1 -9 0 L149 111 C130 113 108 113 92 111 L92 117 a4.5 4.5 0 0 1 -9 0 L83 109 C80 107 78 104 78 101 Z"
    />

    <!-- butter -->
    <g class="butter">
      <rect x="108" y="84" width="26" height="13" rx="3.5" transform="rotate(-7 121 90)" class="fill-butter stroke-paragraph" stroke-width="2.2" />
      <path d="M113 88 h8" transform="rotate(-7 121 90)" class="stroke-surface" stroke-width="2" stroke-linecap="round" />
    </g>

    <!-- garnish on the plate -->
    <g class="garnish">
      <circle cx="44" cy="170" r="8" class="fill-blueberry stroke-paragraph" stroke-width="2.2" />
      <path d="M42 166 l3 2" class="stroke-surface" stroke-width="1.6" stroke-linecap="round" />
      <path d="M190 159 c10 -2 16 6 12 14 c-3 6 -10 9 -14 9 c-4 -3 -9 -9 -8 -15 c1 -5 5 -8 10 -8 z" class="fill-strawberry stroke-paragraph" stroke-width="2.2" stroke-linejoin="round" />
      <path d="M186 158 l4 -6 l3 5 l5 -3" fill="none" class="stroke-leaf" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
    </g>

    <!-- steam -->
    <g class="steam stroke-paragraph" fill="none" stroke-width="2.2" stroke-linecap="round" opacity="0.35">
      <path d="M96 66 q-6 -8 0 -16 q6 -8 0 -16" />
      <path d="M120 60 q-6 -8 0 -16 q6 -8 0 -16" />
      <path d="M144 66 q-6 -8 0 -16 q6 -8 0 -16" />
    </g>
  </svg>
</template>

<style scoped>
.stack {
    overflow: visible;
}

.layer,
.butter,
.syrup,
.garnish,
.steam,
.face {
    transform-box: fill-box;
    transform-origin: 50% 100%;
}

/* the one orchestrated moment: layers drop and squash, then butter, syrup, garnish, steam */
[data-build] .layer {
    animation: drop 620ms cubic-bezier(0.3, 1.4, 0.5, 1) both;
}

[data-build] .face {
    animation: fade-in 300ms ease-out 0.5s both;
}

[data-build] .butter {
    animation: drop 520ms cubic-bezier(0.3, 1.6, 0.5, 1) 0.6s both;
}

[data-build] .syrup {
    transform-origin: 50% 0%;
    animation: pour 600ms ease-out 0.85s both;
}

[data-build] .garnish {
    transform-origin: 50% 50%;
    animation: pop 420ms cubic-bezier(0.3, 1.6, 0.5, 1) 1.15s both;
}

[data-build] .steam {
    animation: rise 900ms ease-out 1.3s both;
}

/* a blink every few seconds keeps the stack alive without demanding attention */
.eyes {
    transform-box: fill-box;
    transform-origin: 50% 50%;
    animation: blink 5s ease-in-out 2.4s infinite;
}

@keyframes drop {
    0% { opacity: 0; transform: translateY(-90px); }
    60% { opacity: 1; transform: translateY(4px) scale(1.06, 0.9); }
    100% { transform: translateY(0) scale(1, 1); }
}

@keyframes pour {
    from { opacity: 0; transform: scaleY(0.2); }
    to { opacity: 1; transform: scaleY(1); }
}

@keyframes pop {
    from { opacity: 0; transform: scale(0.4); }
    to { opacity: 1; transform: scale(1); }
}

@keyframes rise {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 0.35; transform: translateY(0); }
}

@keyframes fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
}

@keyframes blink {
    0%, 92%, 100% { transform: scaleY(1); }
    95% { transform: scaleY(0.1); }
}
</style>
