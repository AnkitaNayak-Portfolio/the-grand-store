import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Edit2, Trash2, Search, AlertTriangle, Layers, X, Upload, Image as ImageIcon } from 'lucide-react';
import api from '../../api';
import { useProducts } from '../../context/ProductContext';

const WHISKY_SUBCATEGORY_DEFAULTS = [
  'Single Malt',
  'Blended Scotch',
  'Single Pot Still',
  'Tennessee & American',
  'Bourbon',
  'Blended Malt & Blended',
  'Irish Whiskey',
  'Rye Whiskey',
];

const WINE_SUBCATEGORY_DEFAULTS = [
  'Red Wine',
  'White Wine',
  'Rose Wine',
  'Sparkling Wine',
  'Fortified Wine',
];

const CATEGORY_STYLE_DEFAULTS = {
  champagne: ['Brut', 'Rosé & Brut Rosé', 'Blanc de Blancs', 'Demi-Sec & Sec', 'Méthode Cap Classique'],
  beer: ['Lager & Pilsner', 'Belgian & Abbey Ales', 'Trappist Ales', 'Wheat, IPA & Fruit Beer'],
  tequila: ['Añejo & Extra Añejo', 'Reposado', 'Blanco', 'Cristalino', 'Specialty & Agave'],
  cognac: ['XO', 'XXO', 'VSOP', 'Reserve & Vintage'],
  sake: ['Junmai Sake', 'Junmai Daiginjo'],
  baijiu: ['Light-Aroma Baijiu', 'Sauce-Aroma Baijiu'],
};

export default function AdminCategories() {
  const { products } = useProducts();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({ id: null, name: '', description: '', isActive: true, image: '', imageUrl: '', imagePublicId: '', brandLogos: [], subcategoryImages: [] });
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingSubcategory, setUploadingSubcategory] = useState('');
  const [newSubcategoryName, setNewSubcategoryName] = useState('');
  const [customSubcategoryNames, setCustomSubcategoryNames] = useState([]);
  const [message, setMessage] = useState('');

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/categories/admin');
      setCategories(data);
    } catch (error) {
      console.error('Error fetching categories:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const openAddModal = () => {
    setFormData({ id: null, name: '', description: '', isActive: true, image: '', imageUrl: '', imagePublicId: '', brandLogos: [], subcategoryImages: [] });
    setCustomSubcategoryNames([]);
    setNewSubcategoryName('');
    setMessage('');
    setIsModalOpen(true);
  };

  const openEditModal = (category) => {
    const imgUrl = category.imageUrl || category.image?.url || (typeof category.image === 'string' ? category.image : '') || '';
    setFormData({
      id: category._id,
      name: category.name,
      description: category.description || '',
      isActive: category.isActive,
      image: imgUrl,
      imageUrl: imgUrl,
      imagePublicId: category.image?.public_id || '',
      brandLogos: category.brandLogos || [],
      subcategoryImages: Array.isArray(category.subcategoryImages) ? category.subcategoryImages : [],
    });
    setCustomSubcategoryNames([]);
    setNewSubcategoryName('');
    setMessage('');
    setIsModalOpen(true);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setMessage('Please select a valid image file');
      return;
    }

    const data = new FormData();
    data.append('image', file);

    setUploadingImage(true);
    setMessage('');
    try {
      const res = await api.post('/categories/upload', data, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setFormData(prev => ({
        ...prev,
        image: res.data.url,
        imageUrl: res.data.url,
        imagePublicId: res.data.public_id
      }));
    } catch (error) {
      setMessage(error.response?.data?.message || 'Error uploading image');
    } finally {
      setUploadingImage(false);
      e.target.value = null;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');
    try {
      if (formData.id) {
        await api.put(`/categories/${formData.id}`, formData);
      } else {
        await api.post('/categories', formData);
      }
      setIsModalOpen(false);
      fetchCategories();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Error saving category');
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm("Are you sure you want to delete this category? This will not delete products in the category, but they may lose their category label.")) {
      try {
        await api.delete(`/categories/${id}`);
        fetchCategories();
      } catch (error) {
        console.error('Error deleting category:', error);
      }
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const data = new FormData();
    data.append('image', file);

    setUploadingLogo(true);
    try {
      const res = await api.post('/categories/upload', data, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setFormData(prev => ({
        ...prev,
        brandLogos: [...prev.brandLogos, { url: res.data.url, public_id: res.data.public_id }]
      }));
    } catch (error) {
      setMessage(error.response?.data?.message || 'Error uploading logo');
    } finally {
      setUploadingLogo(false);
      // Reset input
      e.target.value = null;
    }
  };

  const removeLogo = (index) => {
    setFormData(prev => {
      const newLogos = [...prev.brandLogos];
      newLogos.splice(index, 1);
      return { ...prev, brandLogos: newLogos };
    });
  };

  const handleSubcategoryImageUpload = async (subName, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMessage('Please select a valid image file');
      return;
    }

    const data = new FormData();
    data.append('image', file);
    setUploadingSubcategory(subName);
    setMessage('');
    try {
      const res = await api.post('/categories/upload', data, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setFormData(prev => {
        const current = Array.isArray(prev.subcategoryImages) ? prev.subcategoryImages : [];
        const filteredList = current.filter(item => item.name.toLowerCase() !== subName.toLowerCase());
        return {
          ...prev,
          subcategoryImages: [
            ...filteredList,
            { name: subName, url: res.data.url, public_id: res.data.public_id || '' }
          ]
        };
      });
    } catch (error) {
      setMessage(error.response?.data?.message || `Error uploading image for ${subName}`);
    } finally {
      setUploadingSubcategory('');
      e.target.value = null;
    }
  };

  const removeSubcategoryImage = (subName) => {
    setFormData(prev => ({
      ...prev,
      subcategoryImages: (prev.subcategoryImages || []).filter(
        item => item.name.toLowerCase() !== subName.toLowerCase()
      )
    }));
  };

  const handleAddCustomSubcategory = () => {
    const trimmed = newSubcategoryName.trim();
    if (!trimmed) return;
    setCustomSubcategoryNames(prev => (
      prev.some(n => n.toLowerCase() === trimmed.toLowerCase()) ? prev : [...prev, trimmed]
    ));
    setNewSubcategoryName('');
  };

  const subcategoryOptions = useMemo(() => {
    const catLower = String(formData.name || '').trim().toLowerCase();
    const isWhiskyCat = catLower === 'whisky' || catLower === 'whiskey';
    const isWineCat = catLower === 'wine';

    const names = [];
    const seen = new Set();
    const pushName = (val) => {
      const cleaned = String(val || '').trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      names.push(cleaned);
    };

    if (isWhiskyCat) WHISKY_SUBCATEGORY_DEFAULTS.forEach(pushName);
    if (isWineCat) WINE_SUBCATEGORY_DEFAULTS.forEach(pushName);
    const groupedDefaults = CATEGORY_STYLE_DEFAULTS[catLower];
    if (groupedDefaults) groupedDefaults.forEach(pushName);

    (formData.subcategoryImages || []).forEach(item => pushName(item.name));
    customSubcategoryNames.forEach(pushName);

    if (catLower && !isWineCat && !groupedDefaults) {
      (products || []).forEach(p => {
        const pCat = String(p?.category || p?.type || '').trim().toLowerCase();
        const matchesCat = isWhiskyCat ? (pCat === 'whisky' || pCat === 'whiskey') : pCat === catLower;
        if (matchesCat && p?.subcategory) {
          pushName(p.subcategory);
        }
      });
    }

    return names;
  }, [formData.name, formData.subcategoryImages, customSubcategoryNames, products]);

  const filtered = categories.filter(c => 
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto w-full">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-serif text-[var(--color-ivory)] flex items-center gap-2">
            <Layers className="text-[var(--color-gold)]" /> Configure Categories
          </h1>
          <p className="text-sm text-[var(--color-ivory-muted)] mt-1">Manage product categories (Wine, Rum, Whiskey, etc.)</p>
        </div>
        <button
          onClick={openAddModal}
          className="flex items-center gap-2 bg-[#c9a35b] text-black px-4 py-2 font-bold text-xs uppercase tracking-widest hover:bg-white transition-colors rounded"
        >
          <Plus size={16} /> Add Category
        </button>
      </div>

      <div className="bg-[#0a0a0a] border border-white/10 rounded-xl p-4 flex items-center gap-3 mb-6">
        <Search size={16} className="text-[var(--color-ivory-muted)]" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search categories..."
          className="bg-transparent text-sm text-white outline-none placeholder:text-white/30 w-full"
        />
      </div>

      <div className="overflow-x-auto bg-[#0a0a0a] border border-white/5 rounded-2xl">
        {loading ? (
          <div className="p-12 text-center text-[var(--color-ivory-muted)] animate-pulse">Loading categories...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-[var(--color-ivory-muted)]">No categories found.</div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-[10px] uppercase tracking-widest text-[var(--color-ivory-muted)] bg-black/20">
                <th className="py-4 pl-6 font-semibold">Category</th>
                <th className="py-4 px-6 font-semibold">Slug</th>
                <th className="py-4 px-6 font-semibold">Status</th>
                <th className="py-4 font-semibold text-right pr-6">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c._id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                  <td className="py-4 pl-6">
                    <div className="flex items-center gap-4">
                      {c.imageUrl || c.image?.url || (typeof c.image === 'string' && c.image) ? (
                        <div className="w-10 h-10 rounded-full bg-white/5 border border-[#c9a35b]/30 flex items-center justify-center overflow-hidden p-1 shadow-sm shrink-0">
                          <img src={c.imageUrl || c.image?.url || c.image} alt={c.name} className="w-full h-full object-contain" />
                        </div>
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-white/5 border border-dashed border-white/20 flex items-center justify-center text-white/30 shrink-0" title="No category image">
                          <ImageIcon size={16} className="text-white/25" />
                        </div>
                      )}
                      <span className="text-sm text-[var(--color-ivory)] font-serif font-medium">{c.name}</span>
                      {Array.isArray(c.subcategoryImages) && c.subcategoryImages.length > 0 && (
                        <span className="px-2 py-0.5 text-[10px] uppercase tracking-wider rounded-full bg-[#c9a35b]/15 text-[#e1bd70] border border-[#c9a35b]/30">
                          {c.subcategoryImages.length} Subcategory {c.subcategoryImages.length === 1 ? 'Photo' : 'Photos'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-4 px-6 text-sm text-[var(--color-ivory-muted)]">{c.slug}</td>
                  <td className="py-4 px-6">
                    <span className={`px-2 py-1 text-[10px] uppercase tracking-widest rounded ${c.isActive ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                      {c.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="py-4 text-right pr-6">
                    <button onClick={() => openEditModal(c)} className="text-[var(--color-ivory-muted)] hover:text-white transition-colors p-2" title="Edit Category">
                      <Edit2 size={16} />
                    </button>
                    <button onClick={() => handleDelete(c._id)} className="text-[var(--color-ivory-muted)] hover:text-red-400 transition-colors p-2" title="Delete Category">
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-[#111] border border-white/10 p-6 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto relative">
            <h2 className="text-2xl font-serif text-white mb-6">{formData.id ? "Edit Category" : "Add New Category"}</h2>
            {message && <p className="text-yellow-500 text-sm mb-4"><AlertTriangle className="inline mr-1" size={14}/>{message}</p>}
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs uppercase tracking-widest text-gray-400 mb-1">Name</label>
                <input required type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full bg-black border border-white/10 rounded px-3 py-2 text-white outline-none focus:border-[var(--color-gold)] transition-colors" placeholder="e.g. Wine" />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-widest text-gray-400 mb-1">Description</label>
                <textarea value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} className="w-full bg-black border border-white/10 rounded px-3 py-2 text-white outline-none focus:border-[var(--color-gold)] transition-colors h-24" placeholder="Optional description" />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-widest text-gray-400 mb-1">
                  Category Image
                </label>
                <div className="flex items-center gap-4 bg-black/60 border border-white/10 rounded-lg p-3">
                  {formData.imageUrl || formData.image ? (
                    <div className="relative w-16 h-16 rounded-xl bg-white/5 border border-[var(--color-gold)]/40 p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                      <img
                        src={formData.imageUrl || formData.image}
                        alt="Category preview"
                        className="w-full h-full object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, image: '', imageUrl: '', imagePublicId: '' }))}
                        className="absolute top-0.5 right-0.5 bg-red-600/90 text-white rounded-full p-0.5 hover:bg-red-500 transition-colors shadow-sm"
                        title="Remove image"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-white/5 border border-dashed border-white/20 flex flex-col items-center justify-center text-white/30 shrink-0">
                      <ImageIcon size={20} />
                      <span className="text-[9px] mt-1 font-mono uppercase">IMAGE</span>
                    </div>
                  )}

                  <div className="flex-1">
                    <label className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                      uploadingImage 
                        ? 'bg-white/10 text-white/40 cursor-not-allowed' 
                        : 'bg-[var(--color-gold)]/20 hover:bg-[var(--color-gold)]/30 text-[#e1bd70] border border-[var(--color-gold)]/40'
                    }`}>
                      <Upload size={14} />
                      {uploadingImage ? 'Uploading...' : (formData.imageUrl ? 'Change Image' : 'Upload Image')}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        disabled={uploadingImage}
                        className="hidden"
                      />
                    </label>
                    <p className="text-[10px] text-white/40 mt-1.5">
                      Upload an image for this category.
                    </p>
                  </div>
                </div>
              </div>
              <div className="border-t border-white/10 pt-4">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs uppercase tracking-widest text-gray-400">
                    Subcategory Card Images
                  </label>
                  <span className="text-[10px] text-white/40">
                    Used in mobile home showcase (with app fallback)
                  </span>
                </div>

                <div className="space-y-2.5 bg-black/40 border border-white/10 rounded-lg p-3 max-h-64 overflow-y-auto">
                  {subcategoryOptions.length === 0 ? (
                    <p className="text-xs text-white/40">
                      No subcategories found for this category yet. Add one below to upload a custom image.
                    </p>
                  ) : (
                    subcategoryOptions.map((subName) => {
                      const entry = (formData.subcategoryImages || []).find(
                        (item) => item.name.toLowerCase() === subName.toLowerCase()
                      );
                      const isUploadingThis = uploadingSubcategory === subName;
                      return (
                        <div
                          key={subName}
                          className="flex items-center justify-between gap-3 bg-white/[0.03] border border-white/10 rounded-lg px-3 py-2"
                        >
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            {entry?.url ? (
                              <div className="w-11 h-11 rounded-lg overflow-hidden border border-[#c9a35b]/40 shrink-0 bg-black">
                                <img
                                  src={entry.url}
                                  alt={subName}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-white/5 border border-dashed border-white/20 flex items-center justify-center text-white/25 shrink-0">
                                <ImageIcon size={15} />
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-medium text-white truncate">{subName}</div>
                              <div className="text-[10px] text-white/40 truncate">
                                {entry?.url ? 'Custom Admin photo' : 'Using app default fallback'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <label
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                                isUploadingThis
                                  ? 'bg-white/10 text-white/40 cursor-not-allowed'
                                  : 'bg-[var(--color-gold)]/20 hover:bg-[var(--color-gold)]/30 text-[#e1bd70] border border-[var(--color-gold)]/40'
                              }`}
                            >
                              <Upload size={12} />
                              {isUploadingThis ? 'Uploading...' : entry?.url ? 'Replace' : 'Upload'}
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handleSubcategoryImageUpload(subName, e)}
                                disabled={Boolean(uploadingSubcategory)}
                                className="hidden"
                              />
                            </label>
                            {entry?.url && (
                              <button
                                type="button"
                                onClick={() => removeSubcategoryImage(subName)}
                                className="p-1.5 rounded-md bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
                                title="Remove custom image"
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="flex items-center gap-2 mt-2.5">
                  <input
                    type="text"
                    value={newSubcategoryName}
                    onChange={(e) => setNewSubcategoryName(e.target.value)}
                    placeholder="Add custom subcategory name..."
                    className="flex-1 bg-black border border-white/10 rounded px-3 py-1.5 text-xs text-white outline-none focus:border-[var(--color-gold)]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomSubcategory}
                    className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-xs text-white font-semibold uppercase tracking-wider transition-colors"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 mt-2">
                <input type="checkbox" id="isActive" checked={formData.isActive} onChange={e => setFormData({...formData, isActive: e.target.checked})} className="accent-[var(--color-gold)]" />
                <label htmlFor="isActive" className="text-sm text-white">Active (Visible in Store)</label>
              </div>


              <div className="flex justify-end gap-2 mt-4 border-t border-white/10 pt-4">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 border border-white/20 text-white rounded hover:bg-white/5 transition-colors text-xs uppercase tracking-widest">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[var(--color-gold)] text-black font-bold rounded hover:bg-white transition-colors text-xs uppercase tracking-widest">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
