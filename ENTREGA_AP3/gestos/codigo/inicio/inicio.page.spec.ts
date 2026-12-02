
/* Menú contextual del gesto Long-press */
.book-card {
  position: relative;
}

.contextual-menu {
  position: absolute;
  z-index: 20;
  top: 50%;
  left: 12px;
  right: 12px;
  transform: translateY(-50%);

  padding: 14px;
  border: 1px solid rgba(23, 50, 77, 0.12);
  border-radius: 12px;

  background: #f7f4ed;
  box-shadow: 0 5px 18px rgba(23, 50, 77, 0.22);

  display: flex;
  flex-direction: column;
  gap: 8px;

  strong {
    color: #17324d;
    font-size: 14px;
    text-align: center;
    margin-bottom: 4px;
  }

  ion-button {
    margin: 0;
    --border-radius: 8px;
    --color: #2f7c78;
    font-size: 12px;
  }
}
