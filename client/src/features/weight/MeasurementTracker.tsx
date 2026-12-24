import React, { useState, useEffect } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { LoadingState } from '../../components/ui/LoadingState';
import { useDeleteMeasurement, useMeasurements, useUpsertMeasurement } from '../../services/measurementService';
import { MeasurementLog } from '../../types';
import { showDate } from '../../utils/date';
import { Save, Trash2 } from 'lucide-react';

const FIELDS = [['bodyFatPercentage', 'Body fat', '%'], ['chestCm', 'Chest', 'cm'], ['waistCm', 'Waist', 'cm'], ['hipsCm', 'Hips', 'cm'], ['armsCm', 'Arms', 'cm'], ['legsCm', 'Legs', 'cm']] as const;

interface MeasurementTrackerProps {
  currentDate: string;
}

export const MeasurementTracker: React.FC<MeasurementTrackerProps> = ({ currentDate }) => {
  const { data, isLoading, isFetching, error, refetch } = useMeasurements();
  const { mutateAsync: upsert, isPending: isSaving } = useUpsertMeasurement();
  const { mutateAsync: remove, isPending: isDeleting } = useDeleteMeasurement();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    bodyFatPercentage: '',
    chestCm: '',
    waistCm: '',
    hipsCm: '',
    armsCm: '',
    legsCm: ''
  });

  useEffect(() => {
    const m = data?.find((x) => x.date === currentDate); // the list holds every day
    if (m) {
      setFormData({
        bodyFatPercentage: m.bodyFatPercentage?.toString() || '',
        chestCm: m.chestCm?.toString() || '',
        waistCm: m.waistCm?.toString() || '',
        hipsCm: m.hipsCm?.toString() || '',
        armsCm: m.armsCm?.toString() || '',
        legsCm: m.legsCm?.toString() || ''
      });
    } else {
      setFormData({
        bodyFatPercentage: '',
        chestCm: '',
        waistCm: '',
        hipsCm: '',
        armsCm: '',
        legsCm: ''
      });
    }
  }, [data, currentDate]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNotice(null);
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSave = async () => {
    const payload: any = { date: currentDate };
    Object.keys(formData).forEach(key => {
      const val = (formData as any)[key];
      if (val !== '') payload[key] = Number(val);
    });
    if (Object.keys(payload).length === 1) {
      setNotice({ ok: false, text: 'Please fill in at least one measurement.' });
      return;
    }

    try {
      await upsert(payload);
      setNotice({ ok: true, text: `Measurements of ${showDate(currentDate)} saved.` });
    } catch (err) {
      setNotice({ ok: false, text: `Not saved: ${(err as Error).message || 'please try again'}` });
    }
  };

  const handleDelete = async (m: MeasurementLog) => {
    try {
      await remove(m._id);
      setDeletingId(null);
      setNotice({ ok: true, text: `Measurements of ${showDate(m.date)} deleted.` });
    } catch (err) {
      setNotice({ ok: false, text: `Not deleted: ${(err as Error).message || 'please try again'}` });
    }
  };

  // What was said about one day does not belong to another
  useEffect(() => setNotice(null), [currentDate]);

  if (isLoading) return <LoadingState message="Loading measurements..." />;

  if (!data) return <LoadFailed what="Your measurements" error={error} onRetry={() => void refetch()} retrying={isFetching} />;

  return (
    <Card title="Body Measurements" subtitle="Track your physical changes (cm)">
      <div className="grid grid-cols-2 gap-4 mb-4">
        <Input label="Body Fat %" name="bodyFatPercentage" type="number" suffix="%" value={formData.bodyFatPercentage} onChange={handleChange} />
        <Input label="Chest" name="chestCm" type="number" suffix="cm" value={formData.chestCm} onChange={handleChange} />
        <Input label="Waist" name="waistCm" type="number" suffix="cm" value={formData.waistCm} onChange={handleChange} />
        <Input label="Hips" name="hipsCm" type="number" suffix="cm" value={formData.hipsCm} onChange={handleChange} />
        <Input label="Arms" name="armsCm" type="number" suffix="cm" value={formData.armsCm} onChange={handleChange} />
        <Input label="Legs" name="legsCm" type="number" suffix="cm" value={formData.legsCm} onChange={handleChange} />
      </div>
      {notice && <p role={notice.ok ? 'status' : 'alert'} className={`mb-3 text-sm ${notice.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{notice.text}</p>}
      <Button variant="primary" onClick={handleSave} disabled={isSaving} className="w-full">
        <Save className="w-4 h-4 mr-2" /> Save Measurements
      </Button>
      {data.length > 0 && (
        <div className="mt-6">
          <h4 className="text-sm font-semibold text-white mb-2">Earlier measurements</h4>
          <ul className="divide-y divide-kaizen-border max-h-72 overflow-y-auto text-xs">
            {data.map((m) => (
              <li key={m._id} className="py-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-mono text-white">{showDate(m.date)}</span>
                {FIELDS.map(([key, label, unit]) => (m[key] == null ? null : <span key={key} className="text-kaizen-text-secondary">{label}: {m[key]} {unit}</span>))}
                <span className="ml-auto flex items-center gap-1">
                  {deletingId === m._id ? (
                    <>
                      <Button type="button" variant="danger" size="sm" disabled={isDeleting} onClick={() => void handleDelete(m)}>Delete</Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setDeletingId(null)}>Keep</Button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setDeletingId(m._id)} aria-label={`Delete measurements of ${showDate(m.date)}`} className="w-10 h-10 inline-flex items-center justify-center text-kaizen-subtle hover:text-rose-400 transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
};
