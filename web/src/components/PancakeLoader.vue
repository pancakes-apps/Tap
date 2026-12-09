<template>
  <div class="pancake-loader">
    <div class="pancake-loader__scene">
      <div class="pancake-loader__plate"></div>
      <div class="pancake-loader__stack">
        <div class="pancake-loader__pancake pancake-loader__pancake--1"></div>
        <div class="pancake-loader__pancake pancake-loader__pancake--2"></div>
        <div class="pancake-loader__pancake pancake-loader__pancake--3"></div>
      </div>
      <div class="pancake-loader__butter"></div>
      <div class="pancake-loader__syrup pancake-loader__syrup--left"></div>
      <div class="pancake-loader__syrup pancake-loader__syrup--right"></div>
    </div>
    <p class="pancake-loader__text">Loading...</p>
  </div>
</template>

<style scoped>
.pancake-loader {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem 0;
}

.pancake-loader__scene {
    position: relative;
    width: 180px;
    height: 200px;
    display: flex;
    align-items: flex-end;
    justify-content: center;
}

.pancake-loader__plate {
    position: absolute;
    bottom: 0;
    width: 160px;
    height: 18px;
    background: #E8E0D4;
    border-radius: 50%;
    border-bottom: 4px solid #D4C9BA;
}

.pancake-loader__stack {
    position: absolute;
    bottom: 10px;
    display: flex;
    flex-direction: column-reverse;
    align-items: center;
}

.pancake-loader__pancake {
    width: 120px;
    height: 30px;
    border-radius: 50%;
    background: linear-gradient(to bottom, #E0A430, #D4952A);
    border-bottom: 4px solid #B87A1E;
    margin-top: -6px;
    opacity: 0;
    transform: translateY(-100px) scaleX(0.3);
    animation: pancake-drop 2.6s ease-in-out infinite;
}

.pancake-loader__pancake--1 {
    animation-delay: 0s;
}

.pancake-loader__pancake--2 {
    animation-delay: 0.45s;
    width: 110px;
}

.pancake-loader__pancake--3 {
    animation-delay: 0.9s;
    width: 98px;
}

.pancake-loader__butter {
    position: absolute;
    bottom: 98px;
    width: 24px;
    height: 16px;
    background: #F5D563;
    border-radius: 4px;
    border-bottom: 3px solid #E0BF3A;
    opacity: 0;
    transform: translateY(-50px);
    animation: pancake-drop 2.6s ease-in-out infinite;
    animation-delay: 1.35s;
}

.pancake-loader__syrup {
    position: absolute;
    background: #89551d;
    border-radius: 0 0 8px 8px;
    opacity: 0;
    animation: pancake-drip 2.6s ease-in-out infinite;
    animation-delay: 1.7s;
}

.pancake-loader__syrup--left {
    bottom: 52px;
    left: 44px;
    width: 8px;
    height: 0;
}

.pancake-loader__syrup--right {
    bottom: 58px;
    right: 42px;
    width: 7px;
    height: 0;
}

.pancake-loader__text {
    margin-top: 2rem;
    font-size: 14px;
    color: #888;
    font-weight: 500;
    letter-spacing: 0.08em;
}

/* Keyframes */

@keyframes pancake-drop {
    0% {
        opacity: 0;
        transform: translateY(-100px) scaleX(0.3);
    }

    8% {
        opacity: 1;
    }

    15% {
        opacity: 1;
        transform: translateY(5px) scaleX(1.18);
    }

    22% {
        transform: translateY(0) scaleX(1);
    }

    70% {
        opacity: 1;
        transform: translateY(0) scaleX(1);
    }

    85% {
        opacity: 0;
        transform: translateY(0) scaleX(1);
    }

    100% {
        opacity: 0;
        transform: translateY(-100px) scaleX(0.3);
    }
}

@keyframes pancake-drip {
    0% {
        opacity: 0;
        height: 0;
    }

    68% {
        opacity: 0;
        height: 0;
    }

    72% {
        opacity: 0.9;
    }

    80% {
        height: 26px;
        opacity: 0.9;
    }

    85% {
        height: 26px;
        opacity: 0;
    }

    100% {
        opacity: 0;
        height: 0;
    }
}
</style>
