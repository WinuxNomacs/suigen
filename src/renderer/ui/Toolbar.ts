import { ParticleType } from '../../shared/types';

const DEFAULT_CUSTOM_ENERGY_EV = 10.1987;

export class Toolbar {
  private selectedType: ParticleType | null = null;
  private buttons: NodeListOf<HTMLButtonElement>;
  private energySelect: HTMLSelectElement | null;
  private customEnergyInput: HTMLInputElement | null;
  private onSelect?: (type: ParticleType | null) => void;

  constructor() {
    this.buttons = document.querySelectorAll('.particle-btn');
    this.buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.type as ParticleType;
        if (this.selectedType === type) {
          this.selectedType = null;
          btn.classList.remove('active');
        } else {
          this.buttons.forEach(b => b.classList.remove('active'));
          this.selectedType = type;
          btn.classList.add('active');
        }
        this.onSelect?.(this.selectedType);
      });
    });

    this.energySelect = document.getElementById('photon-energy') as HTMLSelectElement | null;
    this.customEnergyInput = document.getElementById('photon-energy-custom') as HTMLInputElement | null;
    this.energySelect?.addEventListener('change', () => {
      if (!this.customEnergyInput || !this.energySelect) return;
      const custom = this.energySelect.value === 'custom';
      this.customEnergyInput.hidden = !custom;
      if (custom) this.customEnergyInput.focus();
    });
  }

  setOnSelect(cb: (type: ParticleType | null) => void): void {
    this.onSelect = cb;
  }

  getSelectedType(): ParticleType | null {
    return this.selectedType;
  }

  getPhotonEnergy(): number {
    const val = this.energySelect?.value ?? String(DEFAULT_CUSTOM_ENERGY_EV);
    if (val === 'custom') {
      const parsed = Number.parseFloat(this.customEnergyInput?.value ?? '');
      return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_CUSTOM_ENERGY_EV;
    }
    const parsed = Number.parseFloat(val);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_CUSTOM_ENERGY_EV;
  }

  clearSelection(): void {
    this.selectedType = null;
    this.buttons.forEach(b => b.classList.remove('active'));
  }
}
