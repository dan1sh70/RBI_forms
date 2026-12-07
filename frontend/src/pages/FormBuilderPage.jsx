import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Trash2, Save } from 'lucide-react';
import api from '../api/client';

const FIELD_TYPES = ['text', 'number', 'date', 'email', 'dropdown', 'radio', 'checkbox', 'textarea', 'table', 'signature', 'heading'];

export default function FormBuilderPage() {
  const [templates, setTemplates] = useState([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [fields, setFields] = useState([
    { key: 'applicant_name', label: 'Applicant Name', type: 'text', required: true, options: [], order: 0 }
  ]);

  const load = () => {
    api.get('/forms/templates').then((res) => setTemplates(res.data.items || []));
  };

  useEffect(() => {
    load();
  }, []);

  const addField = () => {
    setFields([
      ...fields,
      {
        key: `field_${fields.length + 1}`,
        label: `Field ${fields.length + 1}`,
        type: 'text',
        required: false,
        options: [],
        order: fields.length
      }
    ]);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Form name is required');
    try {
      await api.post('/forms/templates', { name, description, fields });
      toast.success('Dynamic form template saved');
      setName('');
      setDescription('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save form');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Dynamic Form Builder</h1>
        <p className="text-xs text-slate-500">Create custom compliance &amp; operational forms without modifying backend code.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleSave} className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Form Name (e.g. LRS High-Value Declaration)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              placeholder="Description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Form Fields</span>
              <button type="button" onClick={addField} className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline">
                <Plus className="w-3.5 h-3.5" /> Add Field
              </button>
            </div>
            {fields.map((f, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200/70">
                <input
                  value={f.label}
                  onChange={(e) => {
                    const copy = [...fields];
                    copy[idx].label = e.target.value;
                    copy[idx].key = e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                    setFields(copy);
                  }}
                  placeholder="Label"
                  className="col-span-5 px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                />
                <select
                  value={f.type}
                  onChange={(e) => {
                    const copy = [...fields];
                    copy[idx].type = e.target.value;
                    setFields(copy);
                  }}
                  className="col-span-4 px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                >
                  {FIELD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <label className="col-span-2 flex items-center gap-1 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={f.required}
                    onChange={(e) => {
                      const copy = [...fields];
                      copy[idx].required = e.target.checked;
                      setFields(copy);
                    }}
                  />
                  Req
                </label>
                <button
                  type="button"
                  onClick={() => setFields(fields.filter((_, i) => i !== idx))}
                  className="col-span-1 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <button type="submit" className="inline-flex items-center gap-2 px-4 py-2 bg-[#0f766e] text-white text-sm font-medium rounded-lg">
            <Save className="w-4 h-4" /> Save Form Template
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Saved Templates ({templates.length})</h2>
          {templates.map((t) => (
            <div key={t._id} className="p-3 rounded-lg border border-slate-200/80 bg-slate-50/50">
              <div className="text-sm font-semibold text-slate-900">{t.name}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                v{t.version} • {t.fields?.length || 0} fields
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
