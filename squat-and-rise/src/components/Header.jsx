import { FaPlus } from "react-icons/fa";
import "./Header.css";

function Header({ onAdd }) {
  return (
    <header className="squat-rise-header">
      <div className="squat-rise-header-left-part">Squat & Rise</div>

      <button
        onClick={onAdd}
        className="squat-rise-header-right-part"
        aria-label="Add alarm"
      >
        <FaPlus />
      </button>
    </header>
  );
}

export default Header;
